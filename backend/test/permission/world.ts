import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { DataSource, EntityMetadata } from 'typeorm';

import {
  loadCaller,
  OrganizationRequiredError,
  UserCaller,
} from '../../src/common/permission/caller';
import {
  MethodRule,
  Recipe,
  actionOfMethod,
} from '../../src/common/permission/recipe';
import { secure } from '../../src/common/permission/secure';

// The permission test world (Trello RF4uCiqn). One fixed set of people,
// organizations and teams that covers every relationship a grant can reach
// through, and one row per owner in every table a recipe protects.
//
//   Default organization (owner: olivia)
//     Finance team: alice, bob, erin
//     Sales team:   carol, dave, erin
//     no team:      frank
//   Acme organization (owner: olivia)
//     Ops team:     gina, erin
//   in no organization: zoe
//
// Permissions belong to a person in an organization (Trello pdbQfza6):
// "permission @ Default" is that person's grant in Default. olivia owns both
// organizations, so she holds `*` in each. Callers get no baseline here, so
// a test sees exactly the grants it gives.
//
// Every person's integrations are shared with each team they're on, so
// being on Finance shows alice's, bob's and erin's.
//
// Results are compared by name ("alice", "Default"), never by id, so a
// failure reads as "alice saw carol's integration".

type EntityClass = NonNullable<Recipe<any, any>['entity']>;

// How a protected table's rows are owned, read from the recipes
interface Owners {
  userFields: Set<string>;
  organizationFields: Set<string>;
  integrationFields: Set<string>;
}

export const USERS = [
  'olivia',
  'alice',
  'bob',
  'carol',
  'dave',
  'erin',
  'frank',
  'gina',
  'zoe',
] as const;
export type UserName = (typeof USERS)[number];

export const ORGANIZATIONS = ['Default', 'Acme'] as const;
export type OrganizationName = (typeof ORGANIZATIONS)[number];

export const TEAMS = ['Finance', 'Sales', 'Ops'] as const;
export type TeamName = (typeof TEAMS)[number];

export const MEMBERS: Record<OrganizationName | TeamName, UserName[]> = {
  Default: ['olivia', 'alice', 'bob', 'carol', 'dave', 'erin', 'frank'],
  Acme: ['olivia', 'erin', 'gina'],
  Finance: ['alice', 'bob', 'erin'],
  Sales: ['carol', 'dave', 'erin'],
  Ops: ['erin', 'gina'],
};

// The first organization someone is in: where their own rows are seeded,
// and where their caller runs unless a test names another. null for zoe.
export const homeOrganization = (user: UserName): OrganizationName | null =>
  ORGANIZATIONS.find((name) => MEMBERS[name].includes(user)) ?? null;

export const TEAM_ORGANIZATION: Record<TeamName, OrganizationName> = {
  Finance: 'Default',
  Sales: 'Default',
  Ops: 'Acme',
};

// Tables whose rows are the world itself, so they aren't seeded again
const STRUCTURE = new Set([
  'user',
  'organization',
  'organization_user',
  'team',
  'team_user',
  'organization_grant',
  'team_user_integration',
  'permission',
]);

export interface RecipeMethod {
  label: string;
  recipe: Recipe<any, any>;
  method: string;
  rule: MethodRule<any>;
  permission: string | null;
  file: string;
}

const V1 = path.join(__dirname, '../../src/v1');

function filesIn(directory: string, suffix: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return filesIn(full, suffix);
    }
    return entry.name.endsWith(suffix) ? [full] : [];
  });
}

// Every recipe in the codebase, with its file
export function allRecipes(): { file: string; recipe: Recipe<any, any> }[] {
  return filesIn(V1, '.permission.ts')
    .sort()
    .flatMap((file) =>
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      Object.values(require(file) as Record<string, unknown>)
        .filter(
          (value): value is Recipe<any, any> =>
            typeof value === 'object' && value !== null && 'methods' in value,
        )
        .map((recipe) => ({ file, recipe })),
    );
}

// Every method of every recipe, flattened, with a readable label
export function allMethods(): RecipeMethod[] {
  return allRecipes().flatMap(({ file, recipe }) =>
    Object.entries(recipe.methods as Record<string, MethodRule<any>>).map(
      ([method, rule]) => ({
        label: `${recipe.resource ?? path.basename(file, '.permission.ts')}.${method}`,
        recipe,
        method,
        rule,
        permission: recipe.resource
          ? `${recipe.resource}.${rule.permission ?? actionOfMethod(method)}`
          : null,
        file,
      }),
    ),
  );
}

export class World {
  readonly ids: Record<string, string> = {};
  readonly names: Record<string, string> = {};
  // Tables a recipe protects that the world couldn't put rows in, with why
  readonly unseeded: Record<string, string> = {};
  readonly seeded = new Set<string>();

  constructor(readonly dataSource: DataSource) {}

  id(name: string): string {
    const id = this.ids[name];
    if (!id) {
      throw new Error(`No ${name} in the test world`);
    }
    return id;
  }

  name(id: unknown): string {
    return this.names[id as string] ?? `unknown(${String(id)})`;
  }

  private remember(name: string, id: string) {
    this.ids[name] = id;
    this.names[id] = name;
  }

  async build() {
    const query = (sql: string, parameters?: unknown[]) =>
      this.dataSource.query(sql, parameters);

    for (const name of USERS) {
      const [{ id }] = await query(
        `INSERT INTO "user" (name, email, password) VALUES ($1, $2, 'password') RETURNING id`,
        [name, `${name}@permission.test`],
      );
      this.remember(name, id);
    }

    for (const name of ORGANIZATIONS) {
      await this.dataSource.transaction(async (manager) => {
        const [{ id }] = await manager.query(
          `INSERT INTO organization (name, is_default, owner_user_id) VALUES ($1, $2, $3) RETURNING id`,
          [name, name === 'Default', this.id('olivia')],
        );
        this.remember(name, id);
        for (const member of MEMBERS[name]) {
          await manager.query(
            'INSERT INTO organization_user (organization_id, user_id) VALUES ($1, $2)',
            [id, this.id(member)],
          );
        }
      });
    }

    for (const name of TEAMS) {
      const organizationId = this.id(TEAM_ORGANIZATION[name]);
      const [{ id }] = await query(
        'INSERT INTO team (organization_id, name) VALUES ($1, $2) RETURNING id',
        [organizationId, name],
      );
      this.remember(name, id);
      for (const member of MEMBERS[name]) {
        await query(
          'INSERT INTO team_user (organization_id, team_id, user_id) VALUES ($1, $2, $3)',
          [organizationId, id, this.id(member)],
        );
      }
    }

    await this.seedProtectedTables();

    // Every team's members share their integrations with it, so being on
    // Finance reaches alice's, bob's and erin's integrations. Only those in
    // the team's organization can be (Trello ejNdM3Ei): erin's is in
    // Default, so Ops in Acme gets only gina's.
    for (const team of TEAMS) {
      await query(
        `INSERT INTO team_user_integration (team_id, user_integration_id)
         SELECT $1, user_integration.id FROM user_integration
         WHERE user_integration.user_id = ANY($2)
           AND user_integration.organization_id = $3`,
        [
          this.id(team),
          MEMBERS[team].map((member) => this.id(member)),
          this.id(TEAM_ORGANIZATION[team]),
        ],
      );
    }

    await this.setGrants({});
  }

  // How each protected table is owned, read from the recipes' rules
  private ownership(): Map<EntityClass, Owners> {
    const owners = new Map<EntityClass, Owners>();
    for (const { recipe, rule } of allMethods()) {
      if (!recipe.entity) {
        continue;
      }
      const entry = owners.get(recipe.entity) ?? {
        userFields: new Set<string>(),
        organizationFields: new Set<string>(),
        integrationFields: new Set<string>(),
      };
      owners.set(recipe.entity, entry);
      if (rule.rows?.is === 'self') {
        entry.userFields.add(rule.rows.field);
      }
      if (rule.rows?.is === 'organizations') {
        entry.organizationFields.add(rule.rows.field);
      }
      if (rule.own) {
        entry.userFields.add(rule.own as string);
      }
      // Rows found through the integration they belong to point at their
      // owner's integration, even where the column may be empty
      if (rule.rows?.integration && rule.rows.integration !== 'id') {
        entry.integrationFields.add(rule.rows.integration);
      }
    }
    return owners;
  }

  // One row per owner in every table a recipe protects. Columns are filled
  // from the entity's metadata, so a new table is seeded without a change
  // here. Tables that depend on each other are retried until nothing more
  // can be inserted.
  private async seedProtectedTables() {
    const pending = [...this.ownership().entries()]
      .map(([entity, owners]) => ({
        metadata: this.dataSource.getMetadata(entity),
        owners,
      }))
      .filter(({ metadata }) => !STRUCTURE.has(metadata.tableName));

    let progress = true;
    while (pending.length && progress) {
      progress = false;
      for (const entry of [...pending]) {
        try {
          await this.seedTable(entry.metadata, entry.owners);
          this.seeded.add(entry.metadata.tableName);
          delete this.unseeded[entry.metadata.tableName];
          pending.splice(pending.indexOf(entry), 1);
          progress = true;
        } catch (error) {
          this.unseeded[entry.metadata.tableName] = (error as Error).message;
        }
      }
    }
    for (const name of STRUCTURE) {
      this.seeded.add(name);
    }
  }

  private async seedTable(metadata: EntityMetadata, owners: Owners) {
    const rows: { owner: string; fields: Record<string, string> }[] = [];
    if (owners.userFields.size) {
      for (const user of USERS) {
        const fields: Record<string, string> = {};
        for (const field of owners.userFields) {
          fields[field] = this.id(user);
        }
        for (const field of owners.integrationFields) {
          const [integration] = await this.dataSource.query(
            'SELECT id FROM user_integration WHERE user_id = $1 LIMIT 1',
            [this.id(user)],
          );
          if (!integration) {
            throw new Error('needs a row in user_integration first');
          }
          fields[field] = integration.id;
        }
        rows.push({ owner: user, fields });
      }
    } else if (owners.organizationFields.size) {
      for (const organization of ORGANIZATIONS) {
        const fields: Record<string, string> = {};
        for (const field of owners.organizationFields) {
          fields[field] = this.id(organization);
        }
        rows.push({ owner: organization, fields });
      }
    } else {
      rows.push({ owner: 'nobody', fields: {} });
    }

    await this.dataSource.transaction(async (manager) => {
      for (const { owner, fields } of rows) {
        const values = await this.rowValues(metadata, owner, fields);
        const columns = Object.keys(values);
        await manager.query(
          `INSERT INTO "${metadata.tableName}" (${columns.map((c) => `"${c}"`).join(', ')})
           VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
          Object.values(values),
        );
      }
    });
  }

  // The owner's user id, and an organization they belong to
  private ownerIds(owner: string) {
    if ((ORGANIZATIONS as readonly string[]).includes(owner)) {
      return { userId: this.id('olivia'), organizationId: this.id(owner) };
    }
    if (owner === 'nobody') {
      return { userId: this.id('olivia'), organizationId: this.id('Default') };
    }
    const organization =
      ORGANIZATIONS.find((name) => MEMBERS[name].includes(owner as UserName)) ??
      'Default';
    return { userId: this.id(owner), organizationId: this.id(organization) };
  }

  private async rowValues(
    metadata: EntityMetadata,
    owner: string,
    fields: Record<string, string>,
  ): Promise<Record<string, unknown>> {
    const values: Record<string, unknown> = {};
    const { userId, organizationId } = this.ownerIds(owner);

    for (const [property, value] of Object.entries(fields)) {
      const column = metadata.findColumnWithPropertyName(property);
      if (!column) {
        throw new Error(`${metadata.tableName} has no ${property}`);
      }
      values[column.databaseName] = value;
    }

    // Foreign keys, read from Postgres itself (some exist only in
    // migrations, not on the entity): the owner, their organization, or the
    // owner's row in the table pointed at
    const foreignKeys: {
      name: string;
      column: string;
      target: string;
      targetColumn: string;
      nullable: boolean;
    }[] = await this.dataSource.query(
      `SELECT c.conname AS name, a.attname AS column, cf.relname AS target,
              af.attname AS "targetColumn", NOT a.attnotnull AS nullable
         FROM pg_constraint c
         JOIN pg_class cl ON cl.oid = c.conrelid
         JOIN pg_class cf ON cf.oid = c.confrelid
         CROSS JOIN LATERAL unnest(c.conkey, c.confkey) AS k(col, refcol)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.col
         JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = k.refcol
        WHERE c.contype = 'f' AND cl.relname = $1`,
      [metadata.tableName],
    );
    const constraints = new Map<string, typeof foreignKeys>();
    for (const key of foreignKeys) {
      constraints.set(key.name, [...(constraints.get(key.name) ?? []), key]);
    }
    for (const columns of constraints.values()) {
      const required = columns.some(
        (key) => !key.nullable && !(key.column in values),
      );
      if (!required) {
        continue;
      }
      const target = columns[0].target;
      let row: Record<string, unknown> | undefined;
      if (target === 'user') {
        row = { id: userId };
      } else if (target === 'organization') {
        row = { id: organizationId };
      } else {
        const candidates: Record<string, unknown>[] =
          await this.dataSource.query(`SELECT * FROM "${target}"`);
        row =
          candidates.find((c) => c.user_id === userId) ??
          candidates.find((c) => c.organization_id === organizationId) ??
          candidates[0];
        if (!row) {
          throw new Error(`needs a row in ${target} first`);
        }
      }
      for (const key of columns) {
        if (!(key.column in values)) {
          values[key.column] = row[key.targetColumn];
        }
      }
    }

    for (const column of metadata.columns) {
      if (
        column.databaseName in values ||
        column.isNullable ||
        column.default !== undefined ||
        column.isGenerated ||
        column.isCreateDate ||
        column.isUpdateDate ||
        column.isDeleteDate ||
        column.isVersion
      ) {
        continue;
      }
      if (column.databaseName === 'user_id') {
        values.user_id = userId;
      } else if (column.databaseName === 'organization_id') {
        values.organization_id = organizationId;
      } else {
        values[column.databaseName] = this.dummy(column, owner);
      }
    }
    return values;
  }

  private dummy(
    column: EntityMetadata['columns'][number],
    owner: string,
  ): unknown {
    if (column.enum?.length) {
      return column.enum[0];
    }
    if (column.isArray) {
      return '{}';
    }
    const type =
      typeof column.type === 'function'
        ? column.type.name.toLowerCase()
        : String(column.type).toLowerCase();
    if (type.includes('uuid')) {
      return randomUUID();
    }
    if (type.includes('json')) {
      return '{}';
    }
    if (type.includes('bool')) {
      return false;
    }
    if (
      type.includes('int') ||
      type.includes('number') ||
      type.includes('numeric') ||
      type.includes('float') ||
      type.includes('double') ||
      type.includes('real') ||
      type.includes('decimal')
    ) {
      return 1;
    }
    if (type.includes('time') || type.includes('date')) {
      return new Date();
    }
    const text = `${owner}-${column.propertyName}-${randomUUID().slice(0, 8)}`;
    return column.length ? text.slice(-Number(column.length)) : text;
  }

  // Replace everyone's grants with these: "permission @ Default" is the
  // person's grant in Default. "... ended" adds it already taken away
  // (soft-deleted), which must count for nothing.
  async setGrants(grants: Partial<Record<UserName, string[]>>) {
    await this.dataSource.query('DELETE FROM organization_grant');
    for (const [user, list] of Object.entries(grants)) {
      for (const entry of list ?? []) {
        const ended = entry.endsWith(' ended');
        const [permission, scope] = entry
          .replace(/ ended$/, '')
          .split(' @ ')
          .map((s) => s.trim());
        if (!(ORGANIZATIONS as readonly string[]).includes(scope)) {
          throw new Error(
            `"${entry}": grants are held in an organization (${ORGANIZATIONS.join(', ')}), never a team`,
          );
        }
        const [exists] = await this.dataSource.query(
          'SELECT 1 FROM permission WHERE name = $1',
          [permission],
        );
        if (!exists) {
          throw new Error(
            `The permission "${permission}" doesn't exist in the permission table`,
          );
        }
        await this.dataSource.query(
          `INSERT INTO organization_grant (organization_id, user_id, permission, deleted_at)
           VALUES ($1, $2, $3, $4)`,
          [
            this.id(scope),
            this.id(user),
            permission,
            ended ? new Date() : null,
          ],
        );
      }
    }
  }

  // Without the baseline unless a test asks for it, so grants are explicit.
  // In one organization (Trello ejNdM3Ei): the one asked for, else the
  // first they're in, else none (zoe, who is in none).
  caller(
    user: UserName,
    baseline: readonly string[] = [],
    organization: OrganizationName | null = homeOrganization(user),
  ): Promise<UserCaller> {
    return loadCaller(
      this.dataSource,
      this.id(user),
      baseline,
      organization ? this.id(organization) : null,
    );
  }

  // Who owns the rows a caller gets from a method, by name, sorted and
  // without repeats: ['alice', 'bob'] or ['Default']
  async visible(
    recipe: Recipe<any, any>,
    method: string,
    caller: UserCaller,
    // Label rows by this field instead of their owner, e.g. 'id' for teams
    labelField?: string,
  ): Promise<string[]> {
    const rule = (recipe.methods as Record<string, MethodRule<any>>)[method];
    const field =
      labelField ?? rule.rows?.field ?? (rule.own as string | undefined);
    const qb = this.dataSource
      .getRepository(recipe.entity!)
      .createQueryBuilder('secured');
    try {
      secure(qb, recipe, method, caller);
    } catch (error) {
      // Someone in no organization reaches nothing in one
      if (error instanceof OrganizationRequiredError) {
        return [];
      }
      throw error;
    }
    const rows = await qb.getMany();
    const owners = rows.map((row) =>
      field ? this.name((row as Record<string, unknown>)[field]) : 'row',
    );
    return [...new Set(owners)].sort();
  }

  // The id of an owner's row in a recipe's table
  async rowOf(recipe: Recipe<any, any>, owner: string): Promise<string> {
    const metadata = this.dataSource.getMetadata(recipe.entity!);
    const ownerId = this.id(owner);
    const [row] = await this.dataSource.query(
      `SELECT id FROM "${metadata.tableName}" WHERE ${
        metadata.findColumnWithPropertyName('userId')
          ? 'user_id'
          : metadata.findColumnWithPropertyName('organizationId')
            ? 'organization_id'
            : 'id'
      } = $1 LIMIT 1`,
      [ownerId],
    );
    if (!row) {
      throw new Error(`${owner} has no row in ${metadata.tableName}`);
    }
    return row.id;
  }
}

export const sorted = (names: readonly string[]) => [...new Set(names)].sort();
