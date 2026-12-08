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
// - members: the people the caller's `.others` grants reach (everyone in
//   an organization the grant is on, or everyone on a team it is on)
// - organizations: the organizations the caller holds the grant in (a
//   grant on a team counts for that team's organization)
export type Subject = 'self' | 'members' | 'organizations';

// Narrows reads, updates and deletes: only rows whose `field` matches.
export interface RowsRule<Entity> {
  // An entity property (not a column name), so a typo fails to compile
  field: keyof Entity & string;
  // Who the field must point at
  is: 'self' | 'organizations';
  // Also allowed when the caller's team holds the grant ending in `.others`:
  // - members: rows owned by anyone on that team (API keys, sessions)
  // - shared: rows of integrations shared with that team (Trello 8rgMr2wW),
  //   so nothing of an integration shows until its owner shares it
  // - organization: rows owned by anyone in that team's organization, for
  //   the people directory, so admins can find who to add to a team
  withOthers?: 'members' | 'shared' | 'organization';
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
//   grant `resource.permission` (permission defaults to the method name)
// - all: any row, as long as the caller holds the grant somewhere (for
//   tables that belong to nobody yet)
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

export interface Recipe<Entity, Service> {
  // The grant resource its methods are checked against. Services that
  // aren't a grant resource (only internal, system and open methods) leave
  // it out.
  resource?: GrantResource;
  // The table it protects, for column checks and references
  entity?: new (...args: any[]) => Entity;
  // Every public method of the service needs an entry, or it won't compile
  methods: { [Key in keyof MethodsOf<Service>]: MethodRule<Entity> };
}

// Identity function: gives the recipe its types and nothing else. The
// service is only named as a type, so a service can import its own recipe
// later without an import cycle.
export function defineRecipe<Entity, Service>(
  recipe: Recipe<Entity, Service>,
): Recipe<Entity, Service> {
  return recipe;
}
