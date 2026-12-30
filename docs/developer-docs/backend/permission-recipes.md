# Permission Recipes: From a Query to a Permission-Safe Query

> **Status: on `main` (Trello RF4uCiqn).** Every service method that reads
> or writes rows for a person goes through `secure()` or `assertWrite()` with
> its recipe. Grants belong to a person in an organization since Trello
> pdbQfza6. See "Using It in a Service" for the shape, and "Testing" for how
> that's checked.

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
  | {
      kind: 'user';
      userId: string;
      // The organization the request runs in; null only on routes that
      // run in none (@AnyOrganization)
      organizationId: string | null;
      grants: CallerGrant[];
      // Every organization they're in
      memberships: string[];
    }
  | { kind: 'system'; reason: string };
```

`loadCaller(manager, userId)` builds a user caller, and it is the only code
that reads grants. In each organization the user is a member of, they hold:

- their active rows in `organization_grant` (a soft-deleted row is history,
  never a permission)
- the baseline every member holds, `MEMBER_PERMISSIONS` in
  `permission.list.ts`, checked on every request rather than copied into rows
- `*`, if they own the organization

Each grant is tied to its organization. Teams hold no permissions: they only
decide which shared integrations someone reads (see `withOthers: 'shared'`).
When grants move somewhere else (SpiceDB, say), `loadCaller` is what
changes.

Every request runs in one organization (Trello ejNdM3Ei, see
[Authorization](./authorization.md#one-organization-per-request)). The guard
narrows the caller to it with `inOrganization()`, keeping only the grants held
there. A recipe whose rows belong to organizations says how, in its
`organization` field: a column (`organization: 'organizationId'`), or through
the row that owns it (`{ through: 'userIntegrationId', table:
'user_integration' }`). `secure()` then always adds `organization_id = <the
request's>` for a user caller, whatever their grants, and `assertWrite()`
refuses a row in another organization. A service that creates such a row
takes the organization from `organizationFor(caller)`, never from the
request body.

A grant covers a required permission if it is `*`, the same permission, or
that permission's `.others` form. `user.read.others` therefore also covers
`user.read`.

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
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'shared', integration: 'id' },
    },
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'shared', integration: 'id' },
    },
    updateOne: { rows: { field: 'userId', is: 'self' } },
    deleteOne: { rows: { field: 'userId', is: 'self' } },
    readManyPolling: { system: 'the polling scheduler' },
    readIdsByUserIds: {
      internal: 'SearchService, after narrowing to the people the caller can search',
    },
    // ...
  },
});
```

- `resource` plus the method's action is the grant that gets checked. The
  action is the method name without `One` or `Many`, so `readOne` and
  `readMany` both check `userIntegration.read`, `updateOne` checks
  `userIntegration.update` (`actionOfMethod` in `recipe.ts`). Any other
  method name is its own action. A rule can name its grant with
  `permission`, for example `authorize: { permission: 'create', ... }`.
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
| `all` | Any row, as long as the caller holds the grant in some organization | Nothing, or `1 = 0` without the grant |
| `internal` | Only called by a service that has already been secured | Nothing |
| `system` | Only workers call it | Nothing for a system caller; a user is refused |
| `open` | Needs no caller (login, signing up, invitation links, the OAuth flow) | Nothing |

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
   the grant>)`.
3. **`withOthers: 'organization'`**: if the caller holds the `.others` grant,
   add `field IN (<members of the organizations where they hold it>)`, as a
   subquery on `organization_user`.
4. **`withOthers: 'shared'`**: if the caller holds the grant anywhere, add
   `<integration field> IN (<integrations shared with a team they're on>)`,
   as a subquery on `team_user_integration` and `team_user`. No `.others` is
   needed: being on the team is enough. Teams only give read access, so
   `secure()` refuses `shared` on anything but a read or a search.

If no condition applies, it adds `1 = 0`, so the query matches **no rows
rather than every row**. Membership is always a subquery, never a list
loaded into memory first, so `secure()` stays synchronous and the database
does the work in the same query.

## Examples

The examples use this setup:

- The **Default** organization: `owner` (who owns it), `alice`, `bob`, `carol`.
- A **Finance** team in Default: `alice` and `bob`. bob shared his
  integration with Finance.
- An **Acme** organization: only `owner`.
- Everyone has one integration.

The SQL is shown with readable parameter names. The real ones are generated
(`:secure_self_1` and so on) so that several `secure()` calls can share one
query.

### 1. Your Own Rows, and What's Shared With Your Teams

The service builds a plain query:

```ts
const qb = repository.createQueryBuilder('user_integration');
secure(qb, userIntegrationRecipe, 'readMany', caller);
const rows = await qb.getMany();
```

alice holds `userIntegration.read` (everyone does: it's in the baseline):

```sql
SELECT ... FROM user_integration
WHERE (
  user_integration.user_id = :alice
  OR user_integration.id IN (
    SELECT user_integration_id FROM team_user_integration
    JOIN team_user ON team_user.team_id = team_user_integration.team_id
    WHERE team_user.user_id = :alice
  )
)
```

Result: `alice`, `bob`. carol's isn't shared with Finance, so it stays out.

### 2. Everyone in the Organization, With `.others`

API keys use `withOthers: 'organization'`. alice holds
`apiKey.read.others` in Default. The `.others` grant also covers the
plain grant, so both conditions apply:

```sql
SELECT ... FROM api_key
WHERE (
  api_key.user_id = :alice
  OR api_key.user_id IN (
    SELECT user_id FROM organization_user
    WHERE organization_id IN (:defaultOrganization)
  )
)
```

Result: `alice`, `bob`, `carol`, `owner`.

### 3. Changing an Integration Is the Owner's Alone

`updateOne` and `deleteOne` have no `withOthers`, so bob's integration being
shared with Finance doesn't let alice change it:

```sql
SELECT ... FROM user_integration
WHERE (user_integration.user_id = :alice)
```

### 4. No Grant

alice only holds `team.read`, which doesn't cover `userIntegration.read`:

```sql
SELECT ... FROM user_integration
WHERE 1 = 0
```

Result: nothing. The owner, by contrast, gets `*` in Default from
`loadCaller`, but sees only their own integration: `*` doesn't put them on
Finance.

### 5. Rows Owned by an Organization

Teams belong to an organization, not a user:

```ts
readMany: { rows: { field: 'organizationId', is: 'organizations' } },
```

With `team.read` in Default:

```sql
SELECT ... FROM team
WHERE (team.organization_id IN (:defaultOrganization))
```

It returns Default's teams, never Acme's.

### 6. Updates and Deletes Find Through `secure()`

An update or delete secures the query that finds the row. A row out of reach
looks exactly like a row that doesn't exist:

```ts
const qb = repository
  .createQueryBuilder('user_integration')
  .where('user_integration.id = :id', { id });
secure(qb, userIntegrationRecipe, 'deleteOne', caller);
const row = await qb.getOne(); // null for bob's integration, even shared with alice
```

### 7. Own Rows, No Grant Needed

```ts
// user-setting.permission.ts
read: { own: 'userId' },
```

```sql
SELECT ... FROM user_setting
WHERE user_setting.user_id = :alice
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

- **Missing grant**: refused with `Missing the grant userIntegration.create`.
- **`values: { userId: 'self' }`**: `userId` must be the caller. alice
  creating an integration for bob is refused with `userId has to be you`.
- **`values: { organizationId: 'organizations' }`**: it must be an
  organization where the caller holds the grant. alice creating a team in
  Acme is refused.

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
@HasGrantAction('read')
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
`reachableUserIntegrationIds(manager, caller, searchRecipe, method)` runs the
same `rows` rule as a list would and returns the integrations it reaches:
the caller's own, plus those shared with a team they're on. Search filters on
those integration ids. Every document is stamped with its integration, never
a team, so adding someone to a team or sharing an integration rewrites no
documents.

## Testing

The permission tests have their own suite and their own small world of
users, organizations and teams (`backend/test/permission/`). They run
against the e2e Postgres:

```sh
npm run test:permission
```

- **invariants** run every recipe method as each person with no grants, a
  grant in each organization, `.others`, a grant that was taken away, and a
  grant left in an organization they've left. They check who sees what.
  Callers there get no baseline, so a test sees exactly the grants it gives.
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

## Changing Grants

`PUT /v1/organization-grant` replaces someone's grants in one organization.
Holding `organizationGrant.update` there gets you in; three rules in
`organization-grant.rules.ts` then decide what you may change (Trello
FE0TfPQU):

1. Nobody changes their own grants, `*` holders included (`GRANT_SELF`).
2. Every permission added must be one you hold in that organization: the
   same one, its `.others` form, or `*` (`GRANT_NOT_HELD`, which lists
   them).
3. Taking `*` away needs `*` (`GRANT_ADMIN`).

Only the difference between the current grants and the request is checked,
so removing anything other than `*` is open, and a grant the caller doesn't
hold can stay in place. Any refusal is a 403 and nothing is saved. An API key
carries its owner's grants, so it follows the same rules. The member
permissions panel locks the switches these rules would refuse; the backend is
what enforces them.

## Not Built Yet

- Narrowing MCP and API key callers by their consent or key scopes. The plan
  is for `loadCaller` to keep only the grants the scope also covers, so
  `secure()` itself doesn't change.
