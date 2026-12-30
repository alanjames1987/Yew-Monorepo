// Permission recipes (Trello RF4uCiqn): each service describes, as data,
// which records each of its methods may touch. One function, secure(),
// turns a recipe into the conditions a query needs; services never write
// permission logic themselves.
//

import type { GrantAction, GrantResource } from '../auth/grant.decorator';

// Who a rule points at. Kept deliberately small: this list is the real
// design decision, everything else is plumbing.
//
// - self: the caller
// - members: the other members of the organizations where the caller holds
//   the grant's `.others` form
// - organizations: the organizations the caller holds the grant in
export type Subject = 'self' | 'members' | 'organizations';

// Narrows reads, updates and deletes: only rows whose `field` matches.
export interface RowsRule<Entity> {
  // An entity property (not a column name), so a typo fails to compile
  field: keyof Entity & string;
  // Who the field must point at
  is: 'self' | 'organizations';
  // Also allowed:
  // - organization: with the grant's `.others` form, rows owned by anyone in
  //   an organization where the caller holds it (API keys, sessions, the
  //   people directory)
  // - shared: rows of integrations shared with a team the caller is on
  //   (Trello pdbQfza6). Being on the team is enough, no `.others` needed,
  //   and it's only for reads: changing an integration is for its owner.
  withOthers?: 'organization' | 'shared';
  // With `shared`: the field holding the integration's id ('id' on the
  // integration itself)
  integration?: keyof Entity & string;
}

// A reference to another recipe's method: a foreign key in a create or
// update must point at a row the caller could act on with that method.
export interface ReferenceRule {
  // A function so recipes can refer to each other without import cycles
  recipe: () => Recipe<any, any>;
  method: string;
}

// What one service method is allowed to do. One of these kinds:
//
// - rows / values / references: the method acts for a caller, under the
//   grant `resource.permission` (permission defaults to the method's action,
//   see actionOfMethod)
// - all: any row, as long as the caller holds the grant in some
//   organization (for tables that belong to nobody yet)
// - own: only the caller's own records, with no grant needed (your
//   settings, your tutorial progress). Narrows reads by that field, and
//   checks a create writes the caller into it.
// - internal: only ever called by another service that has already been
//   secured; the reason names it
// - system: only workers and other non-user code call it; the reason says
//   which
// - open: needs no caller at all (first run, login); the reason says why
export interface MethodRule<Entity> {
  permission?: GrantAction;
  rows?: RowsRule<Entity>;
  values?: Record<string, 'self' | 'organizations'>;
  references?: Record<string, ReferenceRule>;
  all?: true;
  own?: keyof Entity & string;
  internal?: string;
  system?: string;
  open?: string;
}

// The public methods of a service class
type MethodsOf<Service> = {
  [
    Key in keyof Service as Service[Key] extends (...args: any[]) => any
      ? Key
      : never
  ]: true;
};

// Which organization a row belongs to (Trello ejNdM3Ei). Every user caller
// runs in one organization, and every query on a table that has one is
// narrowed to it, whatever the method's rule.
//
// - a column: the row's own organization id
// - { through, table }: the row belongs to a row of another table, and is
//   in that row's organization: content, tasks, attached configs and team
//   shares through their integration (so the big tables don't repeat it),
//   OAuth tokens through their consent
export type OrganizationRule<Entity> =
  | (keyof Entity & string)
  | {
      through: keyof Entity & string;
      table: 'user_integration' | 'oauth_consent';
    };

export interface Recipe<Entity, Service> {
  // The grant resource its methods are checked against. Services that
  // aren't a grant resource (only internal, system and open methods) leave
  // it out.
  resource?: GrantResource;
  // How a row says which organization it's in. Left out for tables that
  // belong to no single organization: users, sessions, organizations
  // themselves, registered OAuth apps.
  organization?: OrganizationRule<Entity>;
  // The table it protects, for column checks and references
  entity?: new (...args: any[]) => Entity;
  // Every public method of the service needs an entry, or it won't compile
  methods: { [Key in keyof MethodsOf<Service>]: MethodRule<Entity> };
}

// The permission action a method checks when its rule names none: the
// method name without One or Many (readOne and readMany both check read,
// Trello DEKKnFvr). Any other method name is its own action (sync).
export function actionOfMethod(method: string): string {
  return method.replace(/^(create|read|update|delete)(One|Many)$/, '$1');
}

// Identity function: gives the recipe its types and nothing else. The
// service is only named as a type, so a service can import its own recipe
// later without an import cycle.
export function defineRecipe<Entity, Service>(
  recipe: Recipe<Entity, Service>,
): Recipe<Entity, Service> {
  return recipe;
}
