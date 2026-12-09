# Permission Recipes: From a Query to a Permission-Safe Query

> **Status: wired in on the `experimental/permission-recipes` branch
> (Trello RF4uCiqn).** Every service method that reads or writes rows for a
> person goes through `secure()` or `assertWrite()` with its recipe. See
> "Using It in a Service" for the shape, and "Testing" for how that's
> checked.

Every service that acts for a caller has a permission file next to it, for example
`user-integration.permission.ts` beside `user-integration.service.ts`. The
file is a **recipe**: data that says, for each service method, which rows
that method may touch. Services don't write permission checks themselves.
They build their query as usual and hand it to one function, which narrows
it according to the recipe.

There are two entry points, both in `backend/src/common/permission/`:

- **`secure(qb, recipe, method, caller)`** narrows a TypeORM
  `SelectQueryBuilder`. Use it for every read, and for the query that finds
  the row an update or delete changes. A row the caller can't reach is
  simply not found.
- **`assertWrite(manager, recipe, method, caller, values)`** checks the
  values a create or update is about to write. A new row has nothing to
  filter on, so this function checks the values instead.

## The Pieces

### The Caller

`secure()` needs to know who is asking and what they hold. That is the
`Caller` (`caller.ts`):

```ts
type Caller =
  | { kind: 'user'; userId: string; grants: CallerGrant[] }
  | { kind: 'system'; reason: string };
```

`loadCaller(manager, userId)` builds a user caller from the `grant` table,
then adds `*` in every organization the user owns. Each grant sits on either
an organization or a team.

A grant covers a required permission if it is `*`, the same permission, or
that permission's `.others` form. `userIntegration.readMany.others` therefore
also covers `userIntegration.readMany`.

### The Recipe

```ts
export const userIntegrationRecipe = defineRecipe<
  UserIntegrationEntity,
  UserIntegrationService
>({
  resource: 'userIntegration',
  entity: UserIntegrationEntity,
  methods: {
    createOne: { values: { userId: 'self' } },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    updateOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readManyPolling: { system: 'the polling scheduler' },
    readIdsByUserIds: {
      internal: 'SearchService, after narrowing to the people the caller can search',
    },
    // ...
  },
});
```

- `resource` plus the method name is the grant that gets checked:
  `userIntegration.readMany`. A rule can borrow another method's grant with
  `permission`, for example `authorize: { permission: 'createOne', ... }`.
- `methods` must list **every** public method of the service, or the file
  doesn't compile. A misspelled method name or entity field (`userID`) fails
  to compile too.

### Rule Kinds

Each method gets exactly one kind of rule:

| Kind | Meaning | What `secure()` adds |
| --- | --- | --- |
| `rows` | The method acts on rows whose `field` points at the caller, or at an organization where they hold the grant | A `WHERE` on that field (see the examples) |
| `values` / `references` | Creates: owner fields and foreign keys must be ones the caller may use | Nothing; `assertWrite()` checks these |
| `own` | Only the caller's own rows, no grant needed (settings, your grants) | `field = <caller>` |
| `all` | Any row, as long as the caller holds the grant somewhere | Nothing, or `1 = 0` without the grant |
| `internal` | Only called by a service that has already been secured | Nothing |
| `system` | Only workers call it | Nothing for a system caller; a user is refused |
| `open` | Needs no caller (login, first run, the OAuth flow) | Nothing |

`internal`, `system` and `open` all require a written reason. That is
deliberate: about half the methods in the codebase aren't user actions,
and labeling each one makes the security boundary visible during review.

## How `secure()` Builds the Condition

For a `rows` rule, `secure()` collects one condition for each way the
caller is allowed in, then ORs them together and adds the result to the query
with `AND`:

1. **`is: 'self'`**: if the caller holds the grant anywhere, add
   `field = <caller's id>`.
2. **`is: 'organizations'`**: add `field IN (<organizations where they hold
   the grant>)`. A grant on a team counts for that team's organization, so
   this becomes a subquery on `team`.
3. **`withOthers: 'members'`**: if the caller holds the `.others` grant, add
   `field IN (<members of that organization or team>)`, as a subquery on
   `organization_user` or `team_user`.

If no condition applies, it adds `1 = 0`, so the query matches **no rows
rather than every row**. Membership is always a subquery, never a list
loaded into memory first, so `secure()` stays synchronous and the database
does the work in the same query.

## Examples

The examples use the setup from `backend/test/v1/permission/secure.e2e-spec.ts`:

- The **Default** organization: `owner` (who owns it), `alice`, `bob`, `carol`.
- A **Finance** team in Default: `alice` and `bob`.
- An **Acme** organization: only `owner`.
- Everyone has one integration.

The SQL is shown with readable parameter names. The real ones are generated
(`:secure_self_1` and so on) so that several `secure()` calls can share one
query.

### 1. Your Own Rows

The service builds a plain query:

```ts
const qb = repository.createQueryBuilder('user_integration');
secure(qb, userIntegrationRecipe, 'readMany', caller);
const rows = await qb.getMany();
```

alice holds `userIntegration.readMany` on Default:

```sql
SELECT ... FROM user_integration
WHERE (user_integration.user_id = :alice)
```

Result: `alice`.

### 2. Everyone in the Organization, With `.others`

alice holds `userIntegration.readMany.others` on Default. The `.others`
grant also covers the plain grant, so both conditions apply:

```sql
SELECT ... FROM user_integration
WHERE (
  user_integration.user_id = :alice
  OR user_integration.user_id IN (
    SELECT user_id FROM organization_user
    WHERE organization_id IN (:defaultOrganization)
  )
)
```

Result: `alice`, `bob`, `carol`, `owner`.

### 3. Only a Team's Members

The same grant, but on the Finance team instead of the organization:

```sql
SELECT ... FROM user_integration
WHERE (
  user_integration.user_id = :alice
  OR user_integration.user_id IN (
    SELECT user_id FROM team_user
    WHERE team_id IN (:financeTeam)
  )
)
```

Result: `alice`, `bob`.

### 4. No Grant

alice only holds `userIntegration.readOne`, which doesn't cover `readMany`:

```sql
SELECT ... FROM user_integration
WHERE 1 = 0
```

Result: nothing. The owner, by contrast, gets `*` in Default from
`loadCaller` and sees all four.

### 5. Rows Owned by an Organization

Teams belong to an organization, not a user:

```ts
readMany: { rows: { field: 'organizationId', is: 'organizations' } },
```

With `team.readMany` on Default:

```sql
SELECT ... FROM team
WHERE (team.organization_id IN (:defaultOrganization))
```

With the grant on the Finance team instead, it reaches the team's
organization through a subquery:

```sql
SELECT ... FROM team
WHERE (
  team.organization_id IN (
    SELECT organization_id FROM team WHERE id IN (:financeTeam)
  )
)
```

Both return Default's teams. Neither reaches Acme.

### 6. Updates and Deletes Find Through `secure()`

An update or delete secures the query that finds the row. A row out of reach
looks exactly like a row that doesn't exist:

```ts
const qb = repository
  .createQueryBuilder('user_integration')
  .where('user_integration.id = :id', { id });
secure(qb, userIntegrationRecipe, 'deleteOne', caller);
const row = await qb.getOne(); // null for bob's integration, if alice lacks .others
```

### 7. Own Rows, No Grant Needed

```ts
// grant.permission.ts
readMe: { own: 'userId' },
```

```sql
SELECT ... FROM "grant"
WHERE "grant".user_id = :alice
```

### 8. System Callers and System-Only Methods

A system caller is never narrowed:

```ts
secure(qb, userIntegrationRecipe, 'readMany', systemCaller('the indexer'));
// query unchanged, returns all four
```

A user calling a `system` method is refused outright, before any SQL runs:

```ts
secure(qb, userIntegrationRecipe, 'readManyPolling', aliceCaller);
// throws SecureRefusedError: readManyPolling is only for the system
```

## Writes: `assertWrite()`

Creates have no row to filter, so `assertWrite()` checks the values first:

```ts
await assertWrite(manager, userIntegrationRecipe, 'createOne', caller, {
  userId: dto.userId,
});
```

- **Missing grant**: refused with `Missing the grant userIntegration.createOne`.
- **`values: { userId: 'self' }`**: `userId` must be the caller. alice
  creating an integration for bob is refused with `userId has to be you`.
- **`values: { organizationId: 'organizations' }`**: it must be an
  organization where the caller holds the grant, directly or through a team.
  alice creating a team in Acme is refused.

### References Reuse Other Recipes

A foreign key must point at a row the caller could act on under **that
row's own** recipe. Attaching an embedding config to an integration:

```ts
createOne: {
  values: {},
  references: {
    userIntegrationId: { recipe: () => userIntegrationRecipe, method: 'updateOne' },
    embeddingConfigId: { recipe: () => embeddingConfigRecipe, method: 'readOne' },
  },
},
```

For each reference, `assertWrite()` builds an existence query on the target
table and runs it through `secure()` with the target recipe:

```sql
SELECT 1 FROM user_integration secure_reference
WHERE secure_reference.id = :userIntegrationId
  AND (secure_reference.user_id = :alice)
```

When alice passes bob's integration, nothing matches and she gets
`userIntegrationId was not found`. She gets the same answer whether the row
doesn't exist or is out of reach, so the error doesn't reveal that it exists.
Nothing about integrations is repeated in the embedding config recipe.
Changing who may update an integration automatically changes who may attach
configs to it.

## Using It in a Service

### Where the Caller Comes From

`AuthorizationGuard` (and `McpAuthorizationGuard` for MCP) loads the
signed-in user's `Caller` once per request and puts it on the request. A
controller passes it on with `callerOf(req)`:

```ts
@Get()
@HasGrantAction('readMany')
async readMany(@Req() req: BaseRequest, @Query() query: ReadManyQueryDTO) {
  return this.userIntegrationService.readMany({ caller: callerOf(req), ...query });
}
```

The controller still checks the grant with `@HasGrantAction` first. That
decides **whether** the caller may call the method at all. `secure()` is the
second layer and decides **which rows** they reach.

### The Service Takes a Caller, Not a userId

Every service input that used to take `userId` (or an optional `user`) now
takes a required `caller: Caller`. Because it's required, code that doesn't
say who it acts for doesn't compile. There is no default to fall back on.

```ts
async readMany(values: ReadManyInput) {
  const qb = this.repository.createQueryBuilder('user_integration');
  secure(qb, userIntegrationRecipe, 'readMany', values.caller);
  // ...filters, sorting and paging as before
  return qb.getManyAndCount();
}

async createOne(values: CreateOneInput) {
  await assertWrite(this.repository.manager, userIntegrationRecipe, 'createOne',
    values.caller, { userId: values.userId });
  return this.repository.save(this.repository.create({ ... }));
}
```

`readOne`, `updateOne` and `deleteOne` usually share one private helper that
finds the row through `secure()`, so a row out of reach is "not found":

```ts
private async findOwned(caller: Caller, id: string, method: 'readOne' | 'updateOne' | 'deleteOne') {
  const entity = await secure(
    this.repository.createQueryBuilder('api_key').where('api_key.id = :id', { id }),
    apiKeyRecipe, method, caller,
  ).getOne();
  if (!entity) throw new ApiKeyNotFoundError(id);
  return entity;
}
```

### Workers, the CLI and Cascades: `systemCaller('why')`

Code that doesn't act for a person passes a system caller with a reason.
The reason is what shows up in logs, and it is what a reviewer reads:

```ts
const POLLER = systemCaller('the poller');
await this.userIntegrationService.updateOne({ caller: POLLER, id, syncState });
```

Some examples:
- The poller and the worker endpoints (behind the worker token).
- The OAuth callback and credential refresh.
- CLI commands.
- The guards loading the user a session belongs to.
- Adding the creator to their own new organization.
- Logging out of the session the request came in on.

`actingUserId(caller)` gives the user id for something that must be stored
against a person, such as `createdByUserId`. It throws for a system caller.
`callerLabel(caller)` is for logs.

### Search

OpenSearch has no SQL, so search can't take a query builder.
`reachableUserIds(manager, caller, searchRecipe, method)` runs the same
`rows` rule as a list would and returns the user ids it reaches. Search turns
those into a `terms` filter on integration ids.

## Testing

The permission tests have their own suite and their own small world of
users, organizations and teams (`backend/test/permission/`). They run
against the e2e Postgres:

```sh
npm run test:permission
```

- **invariants** run every recipe method as each person with no grants, a
  grant on an organization, a grant on a team, and `.others`. They check who
  sees what.
- **writes** check owner fields, references, and that an update can't move a
  row to another owner.
- **scenarios** are named stories, such as "a Finance lead sees Finance's
  integrations but not Sales'".
- **enforcement** reads the source:
  - Every method whose rule narrows a query must reach `secure()`
    (directly or through a same-file helper).
  - Every create with owner or reference checks must call `assertWrite()`.
  - No controller or MCP tool may call a `system` or `internal` method
    unless it's on the reasoned exemption list in that file.

`recipe.coverage.spec.ts` checks what the compiler can't:

- every service that takes a caller has a recipe file (one that never does, like login or the integration catalog, has none)
- every method has exactly one kind of rule
- every reference points at a real method

## Not Built Yet

- **Giving grants.** Only `OrganizationService` writes grants, giving an
  organization's creator `*`. There's no endpoint for a person to give one,
  so there's no rule for it yet. The tests for "nobody can give more than
  they hold" are written and skipped in `writes.permission-spec.ts`.
- Narrowing MCP and API key callers by their consent or key scopes. The plan
  is for `loadCaller` to keep only the grants the scope also covers, so
  `secure()` itself doesn't change.
