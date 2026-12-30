import { App } from '../util/app.module';
import { SecureRefusedError, secure } from '../../src/common/permission/secure';
import {
  MEMBERS,
  ORGANIZATIONS,
  OrganizationName,
  RecipeMethod,
  TEAM_ORGANIZATION,
  TEAMS,
  USERS,
  UserName,
  World,
  allMethods,
  homeOrganization,
  sorted,
} from './world';

// Rules that must hold for every recipe, checked by looping over all of
// them (Trello RF4uCiqn). A new table is covered the day its recipe is
// written, with no new test.

const methods = allMethods();
const rowsMethods = methods.filter((m) => m.rule.rows && m.recipe.entity);
const ownMethods = methods.filter((m) => m.rule.own && m.recipe.entity);
const allKind = methods.filter((m) => m.rule.all && m.recipe.entity);
const systemMethods = methods.filter((m) => m.rule.system);

const table = (list: RecipeMethod[]) =>
  list.map((m) => [m.label, m] as [string, RecipeMethod]);

describe('Permission invariants', () => {
  let world: World;

  beforeAll(async () => {
    const options = await App.init();
    await App.clearDatabase();
    world = new World(options.dataSource);
    await world.build();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  afterEach(async () => {
    await world.setGrants({});
  });

  const checked = methods.filter(
    (m) =>
      m.permission &&
      (m.rule.rows || m.rule.all || m.rule.values || m.rule.references),
  );
  it.each(table(checked))(
    '%s checks a permission that exists',
    async (_label, m) => {
      const names = [m.permission!];
      if (m.rule.rows?.withOthers === 'organization') {
        names.push(`${m.permission}.others`);
      }
      const rows: { name: string }[] = await world.dataSource.query(
        'SELECT name FROM permission WHERE name = ANY($1)',
        [names],
      );
      expect(rows.map((row) => row.name).sort()).toEqual(names.sort());
    },
  );

  it('the world has rows in every table a recipe protects', () => {
    expect(world.unseeded).toEqual({});
  });

  // A method whose table the world couldn't fill fails with the reason,
  // rather than passing with nothing to look at
  const requireSeeded = (m: RecipeMethod) => {
    const tableName = world.dataSource.getMetadata(m.recipe.entity!).tableName;
    if (!world.seeded.has(tableName)) {
      throw new Error(
        `The test world has no rows in ${tableName}: ${world.unseeded[tableName]}`,
      );
    }
  };

  // The widest grant a rule takes: .others where it reaches members
  const others = (m: RecipeMethod) =>
    m.rule.rows?.withOthers === 'organization'
      ? `${m.permission}.others`
      : m.permission!;

  // The teams each person is on
  const teamsOf = (user: UserName) =>
    TEAMS.filter((team) => MEMBERS[team].includes(user));

  // Every request runs in one organization (Trello ejNdM3Ei). In a table
  // that belongs to organizations, only rows of the one the caller is in
  // are reached; each person's own rows are seeded in their first one.
  const inOrganization = (
    m: RecipeMethod,
    users: readonly UserName[],
    organization: OrganizationName,
  ) =>
    sorted(
      m.recipe.organization
        ? users.filter((user) => homeOrganization(user) === organization)
        : users,
    );

  // What a plain grant reaches: your own rows, or the organization's rows.
  // Where integrations are shared, also those of everyone on your teams in
  // the organization, since sharing an integration with a team shares it
  // with all of them.
  const plain = (
    m: RecipeMethod,
    user: UserName,
    organization: OrganizationName,
  ) => {
    if (m.rule.rows!.is !== 'self') {
      return [organization];
    }
    if (m.rule.rows!.withOthers === 'shared') {
      return inOrganization(
        m,
        [
          user,
          ...teamsOf(user)
            .filter((team) => TEAM_ORGANIZATION[team] === organization)
            .flatMap((team) => MEMBERS[team]),
        ],
        organization,
      );
    }
    return inOrganization(m, [user], organization);
  };

  // Teams only give read access (Trello pdbQfza6)
  it.each(
    table(rowsMethods.filter((m) => m.rule.rows!.withOthers === 'shared')),
  )('%s widens by teams only for a read', (_label, m) => {
    const [resource, action] = m.permission!.split('.');
    expect(resource === 'search' || action.startsWith('read')).toBe(true);
  });

  describe.each(table(rowsMethods))('%s', (_label, m) => {
    it('without any grant, nobody but the owner sees a row', async () => {
      requireSeeded(m);
      for (const user of USERS.filter((u) => u !== 'olivia')) {
        expect({
          user,
          sees: await world.visible(
            m.recipe,
            m.method,
            await world.caller(user),
          ),
        }).toEqual({ user, sees: [] });
      }
    });

    it('a plain grant on the organization reaches only what it should', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${m.permission} @ Default`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual(plain(m, 'alice', 'Default'));
    });

    it('.others on the organization reaches its members', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${others(m)} @ Default`] });
      const expected =
        m.rule.rows!.withOthers === 'organization'
          ? inOrganization(m, MEMBERS.Default, 'Default')
          : plain(m, 'alice', 'Default');
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual(expected);
    });

    it('a grant in Acme reaches Acme, never Default', async () => {
      requireSeeded(m);
      await world.setGrants({ gina: [`${others(m)} @ Acme`] });
      const expected =
        m.rule.rows!.withOthers === 'organization'
          ? inOrganization(m, MEMBERS.Acme, 'Acme')
          : plain(m, 'gina', 'Acme');
      expect(
        await world.visible(m.recipe, m.method, await world.caller('gina')),
      ).toEqual(expected);
    });

    it('a grant that was taken away counts for nothing', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${others(m)} @ Default ended`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual([]);
    });

    it('a grant in an organization you are not in counts for nothing', async () => {
      requireSeeded(m);
      await world.setGrants({ zoe: [`${others(m)} @ Default`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('zoe')),
      ).toEqual([]);
    });

    // olivia owns both organizations, so she holds `*` in each (Trello
    // pdbQfza6): the organizations' things, but other people's integrations
    // only through her teams, and she's on none. Only ever in the one
    // organization the request runs in (Trello ejNdM3Ei).
    it.each(ORGANIZATIONS.map((o) => [o]))(
      "an owner reaches their organization's things in %s, but integrations only through teams",
      async (organization) => {
        requireSeeded(m);
        // Someone else holds something in each, so grant tables have rows
        await world.setGrants({
          frank: ['team.read @ Default'],
          gina: ['team.read @ Acme'],
        });
        // The people directory reaches everyone in the organization
        const expected =
          m.rule.rows!.is !== 'self'
            ? [organization]
            : m.rule.rows!.withOthers === 'organization'
              ? inOrganization(m, MEMBERS[organization], organization)
              : inOrganization(m, ['olivia'], organization);
        expect(
          await world.visible(
            m.recipe,
            m.method,
            await world.caller('olivia', [], organization),
          ),
        ).toEqual(expected);
      },
    );

    it("the same grant in Default doesn't reach Acme for someone in both", async () => {
      requireSeeded(m);
      await world.setGrants({ erin: [`${others(m)} @ Default`] });
      expect(
        await world.visible(
          m.recipe,
          m.method,
          await world.caller('erin', [], 'Acme'),
        ),
      ).toEqual([]);
    });

    it("no grant in Default reaches zoe's rows or Acme's rows", async () => {
      requireSeeded(m);
      await world.setGrants({ alice: ['* @ Default'] });
      const seen = await world.visible(
        m.recipe,
        m.method,
        await world.caller('alice'),
      );
      expect(seen).not.toContain('zoe');
      expect(seen).not.toContain('gina');
      expect(seen).not.toContain('Acme');
    });

    it("someone else's grant gives you nothing", async () => {
      requireSeeded(m);
      await world.setGrants({ carol: [`${others(m)} @ Default`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual([]);
    });
  });

  describe.each(table(ownMethods))('%s (own)', (_label, m) => {
    // Everyone holds something, so tables like `grant` have rows to find
    const someGrants = {
      alice: ['team.read @ Default'],
      bob: ['team.read @ Default'],
      gina: ['team.read @ Acme'],
    };

    // Whether a user has any row of their own in this table; olivia owns
    // the organizations, nobody else does
    const ownsRows = async (user: UserName) => {
      const metadata = world.dataSource.getMetadata(m.recipe.entity!);
      const column = metadata.findColumnWithPropertyName(m.rule.own as string)!;
      const [row] = await world.dataSource.query(
        `SELECT 1 FROM "${metadata.tableName}" WHERE "${column.databaseName}" = $1 LIMIT 1`,
        [world.id(user)],
      );
      return Boolean(row);
    };

    it('reaches only your own rows, with no grant', async () => {
      requireSeeded(m);
      await world.setGrants(someGrants);
      for (const user of ['alice', 'bob', 'zoe'] as UserName[]) {
        expect({
          user,
          sees: await world.visible(
            m.recipe,
            m.method,
            await world.caller(user),
          ),
        }).toEqual({
          user,
          // Someone in no organization can't make a request in one
          sees:
            (await ownsRows(user)) &&
            (homeOrganization(user) || !m.recipe.organization)
              ? [user]
              : [],
        });
      }
    });

    it('does not widen with *', async () => {
      requireSeeded(m);
      await world.setGrants({ ...someGrants, alice: ['* @ Default'] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual((await ownsRows('alice')) ? ['alice'] : []);
    });
  });

  describe.each(table(allKind))('%s (all)', (_label, m) => {
    it('reaches nothing without the grant', async () => {
      requireSeeded(m);
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual([]);
    });

    it('reaches every row with the grant', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${m.permission} @ Default`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).not.toEqual([]);
    });
  });

  describe.each(table(systemMethods))('%s (system)', (_label, m) => {
    it('refuses a user, even one holding *', async () => {
      await world.setGrants({ alice: ['* @ Default'] });
      const qb = world.dataSource
        .getRepository('user')
        .createQueryBuilder('secured');
      const caller = await world.caller('alice');
      expect(() => secure(qb, m.recipe, m.method, caller)).toThrow(
        SecureRefusedError,
      );
    });
  });
});
