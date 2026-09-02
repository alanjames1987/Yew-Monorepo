# Permissions

> **Status: proposed design, not yet implemented.** This describes the
> planned V2 permission system (see `docs/docs/roadmap/detailed-roadmap.md`
> — permissions is the prerequisite unlock for the MCP server and
> conversational assistant). Nothing in this document is live in the
> codebase today. It's written here rather than in `plans/` because it's
> intended to become the reference doc once built, not just a reasoning
> trail — but until it's implemented, treat every code sample as a
> proposal, not current behavior.

This document is about **authorization** — what a given principal is
allowed to do. It's a different concern from
[`authorization.md`](./authorization.md), which (despite the filename)
is actually about **authentication** — cookie-based sessions, how a
request proves *who* it's from. This document assumes that question is
already answered and covers what happens next: given a known principal,
what can they see or do.

## 1. API security: no cross-resource joins, ever

**Rule**: no API in this system may join, populate, or resolve a foreign
key into another resource's data, at any depth. An endpoint returns its
own resource's fields plus foreign key IDs as plain strings — never the
referenced object, expanded or embedded.

**Why this is a permission rule, not just a style rule**: every resource
is responsible for its own authorization check, and only its own. If a
child resource's API were allowed to join in its parent's data, the
parent's fields would be returned to a caller whose permissions were only
ever checked against the *child* — the parent's own authorization gate
never ran. Once that's allowed once, "does this user have access to X" no
longer has one answer; it depends on which path was used to reach X. Banning
joins entirely removes that ambiguity structurally, not by convention: a
resource's API has no code path capable of returning another resource's
data, so there's nothing to review for later.

**Concrete example**: `UserIntegrationContent` has a foreign key to
`UserIntegration`, which (once teams exist) will belong to a team, which
belongs to a company.

- `GET /v1/user-integration-content/:id` returns `userIntegrationId` as a
  plain string. It does **not** return the integration's name, its team,
  or anything else about it — even though that data is one join away and
  would be convenient to include.
- To find out anything about that integration, the caller makes a
  *separate* call: `GET /v1/user-integration/:id`. That call re-checks
  permissions independently — against the integration's own authorization
  logic, not "well, they could already see a piece of its content."
- This holds at every hop. Reading a `Team` never returns its `Company`'s
  fields inline; reading a `Company` never returns its `Team`s inline.

**Accepted cost**: a caller walking content → integration → team → company
makes four separate, independently-authorized requests instead of one
joined query. That's the price of the guarantee that access never travels
across a foreign key implicitly.

## 2. Entities and APIs

The permission object in section 3 isn't freestanding - it's computed from
real tables. This section is the schema and API surface that has to exist
for that computation to have anything to read.

### New tables

| Table | Purpose | Key fields |
|---|---|---|
| `company` | The org root. | `id`, `name` |
| `user_company` | Join table: a user's membership + scopes at the company level. | `userId`, `companyId`, `scopes: string[]`, `source` |
| `team` | A team within a company. | `id`, `companyId`, `name`, `parentTeamId` (nullable, capped at one level - see section 3) |
| `user_team` | Join table: a user's membership + scopes at the team level. | `userId`, `teamId`, `scopes: string[]`, `source` |
| `permission_grant` | Backs `directGrants` in the permission object - an ad-hoc grant independent of team/company membership. | `userId`, `scope`, `resourceType` (nullable), `resourceId` (nullable), `source`, `grantedBy`, `grantedAt` |

`user_company` and `user_team` are exactly what they sound like - plain
join tables - except each row also carries the `scopes` array itself, not
just the membership. The join *is* the grant; there's no separate
"assign scopes" step after adding someone to a team.

All five get standard soft-delete (`deletedAt`), matching every other
entity in this codebase - removing someone from a team is a delete on
`user_team`, not a scopes-array mutation, so its own row's history isn't
destroyed by editing in place.

### Existing tables that need a new field - the real gap this section exists to name

`UserIntegrationEntity` and `EmbeddingConfigEntity` **only have `userId`
today** - confirmed by reading both entities directly, not assumed. There
is currently no column on either one that a team-scoped permission check
could resolve against. Without this, "a team's members can search this
team's integrations" has no data to answer "which integrations are this
team's" - the permission object's `teams[].scopes` would have nothing to
filter by.

Both need a new nullable `teamId` column:

- `user_integration.teamId` (nullable) - `null` means personally-owned,
  exactly like every integration today; setting it is what makes the
  integration visible to that team's members via the traversal in
  section 4, Example B.
- `embedding_config.teamId` (nullable) - same reasoning. Without this,
  there's no way to gate who can attach an embedding config to a team
  integration beyond "whoever happens to own the config."

`UserIntegrationEmbeddingConfigEntity` (the existing join table
attaching an embedding config to an integration - this part is already
built, not a gap) has no scope/permission data on it at all today; it's
purely functional. Once `embedding_config.teamId` exists, attaching one
to an integration should require the actor to hold `integration.update`
on the integration *and* `embeddingConfig.read` (or similar) on the
config - two independent checks, not a new field on this join table
itself.

### New/modified APIs

| API | Notes |
|---|---|
| `CompanyController` (`/v1/company`) | Standard CRUD. |
| `UserCompanyController` (`/v1/user-company`) | CRUD on the join+scopes rows - this is where company membership and its scopes are actually managed. |
| `TeamController` (`/v1/team`) | Standard CRUD; `parentTeamId` optional on create. |
| `UserTeamController` (`/v1/user-team`) | CRUD on the join+scopes rows, same shape as `UserCompanyController`. |
| `PermissionGrantController` (`/v1/user/:userId/grant`) | Create/read/delete on `permission_grant` rows - the management surface for direct, outside-of-team access. |
| `UserIntegrationController` (existing) | Add `teamId` to create/update DTOs. Changing `teamId` needs its own check: `integration.update` on the integration *and* `team.manage` on the destination team - moving something into a team is a team-level action, not just an integration-level one. |
| `EmbeddingConfigController` (existing) | Same `teamId` addition and the same two-sided check. |
| A "my permissions" endpoint (e.g. `GET /v1/me/permissions`) | Not identified until writing this section - the frontend needs *some* way to read the current user's own effective scopes/team memberships to render UI conditionally, and nothing above provides that without it being its own endpoint. |

### Gaps this raised that aren't fully resolved yet

- **Company bootstrap.** Who creates the first company, and does
  self-hosted (today's single-user, no-company-at-all mode) get an
  implicit personal company, or does the company concept only exist once
  someone deliberately creates one? Affects whether every existing
  self-hosted user needs a migration-created company or not.
- **Orphaned resources on team removal.** If a user is removed from a
  team, what happens to `UserIntegration`/`EmbeddingConfig` rows they
  personally created that have `teamId` set to that team? Options range
  from "nothing, teamId is independent of who created it" to "blocked
  until reassigned." Not decided.
- **Deletion cascade.** Deleting a `company` - what happens to its
  `team`s, `user_company`/`user_team` rows, and any `teamId`-tagged
  integrations/configs? Needs an explicit policy given everything here is
  soft-deleted, not actually removed.
- **The object-builder itself.** Not a table, but a new service (resolving
  `user_company`/`user_team`/`permission_grant` into the object in
  section 3) needs to exist and be the single place this computation
  happens - called out explicitly so it doesn't get reinvented ad hoc
  inside individual controllers later.

## 3. The permission object

The permission object is built once per request (for a session-authenticated
user or an authenticated API key — see "Principals" below), attached to the
request, and used by every downstream check. It contains only what's needed
to answer authorization questions: **IDs and scopes, never display data**
(names, etc. belong to a separate lookup against the resource's own API,
not to this object).

```jsonc
{
  "principalId": "usr_01h8z9k2",
  "principalType": "user",          // "user" | "apiKey" — see Principals below
  "computedAt": "2026-09-02T02:41:00Z",

  "global": {
    "scopes": []
  },

  "company": {
    "id": "cmp_acme",
    "source": "manual",              // vs a future "synced:google-workspace"
    "scopes": ["search.read"]
  },

  // Flat today - parentTeamId is always null right now (see "Nested
  // teams" below). The traversal logic already walks parentTeamId when
  // present, so enabling one level of nesting later is a data change,
  // not a reshape of this object.
  "teams": [
    {
      "id": "team_sales",
      "parentTeamId": null,
      "source": "manual",
      "scopes": ["search.read", "integration.read"]
    }
  ],

  // Grants outside of any team - either company-wide for one scope
  // (resourceId: null) or scoped to one specific resource.
  "directGrants": [
    {
      "scope": "integration.create",
      "resourceType": null,
      "resourceId": null,
      "source": "manual",
      "grantedBy": "usr_admin_01",
      "grantedAt": "2026-08-01T00:00:00Z"
    },
    {
      "scope": "integration.read",
      "resourceType": "userIntegration",
      "resourceId": "ui_finance_drive",
      "source": "manual",
      "grantedBy": "usr_admin_01",
      "grantedAt": "2026-08-15T00:00:00Z"
    }
  ],

  // Flattened union of global + company + every team's scopes + every
  // company-wide directGrant (resourceId: null). The fast "does this
  // principal have X anywhere" check. Resource-scoped directGrants are
  // deliberately excluded from this list - checking those requires
  // knowing which resource is being accessed, so they're checked
  // separately (see section 3), never folded into a flat set.
  "effectiveScopes": ["search.read", "integration.read", "integration.create"]
}
```

### Design decisions worth stating explicitly

- **Scopes are `resource.action` strings** (e.g. `integration.read`,
  `team.manage`), following the same pattern used for existing route-level
  checks. A central scope registry should validate that every scope
  referenced by a route actually exists, and flag scopes that are defined
  but never checked anywhere.
- **Additive only, no explicit deny.** The effective permission for a
  scope is "does it appear anywhere in the object," full stop - highest
  access wins, matching GitHub's model rather than AWS IAM's layered
  allow/deny evaluation. Simpler to reason about; the tradeoff is no way
  to carve out an exception *downward* from a broader grant. Revisit if a
  real case for that shows up - don't add deny support speculatively.
- **`source` on every grant-bearing entry**, even though nothing writes
  anything but `"manual"` today. This is what makes a future
  permission-sync integration (mirroring a connected source's own ACLs,
  the way Glean does) additive later rather than a redesign: a sync job
  becomes another writer that can safely replace only the grants it
  created, by filtering on its own `source` value, without touching
  anything a human set by hand.
- **Nested teams**: `parentTeamId` exists on every team now, always
  `null`. When nesting is turned on, it will be capped at one level
  (a team with a parent cannot itself be a parent) rather than arbitrary
  depth - this is what makes the self-reference safe: a cycle would
  require a third hop that the cap makes structurally impossible, so no
  cycle-detection logic is needed.
- **Not included here on purpose**: feature/package entitlements (which
  plan a company is on, what features it unlocks). That's a separate
  system, checked at a handful of feature-gate boundaries company-wide,
  not per-resource per-request like this object - conflating the two
  under the word "permission" is exactly the mistake worth avoiding by
  naming them differently from the start.

### Principals: users and API keys build the same object

A request is authorized either by a session cookie (a user) or an API key.
Both resolve, via an auth-normalization step, to the *same* permission
object shape above - only `principalType` and how `principalId` was
resolved differ. An API key is a first-class principal, assignable to
teams and direct grants exactly like a user, not a scoped delegation of
whichever user created it. This is why building this object correctly
matters before the MCP server exists: an MCP client authenticates with an
API key, and it needs to go through the exact same authorization path a
logged-in user does, not a separate, thinner one.

## 4. Traversal: checking the object against a request

A few concrete examples of how a route uses the object above. In every
case, the object is already attached to the request (built once, not
rebuilt per check) - these are read-only lookups against it, not new
queries.

### Example A: reading a single resource by ID

`GET /v1/user-integration/:id` — checking `integration.read` for a
specific integration belonging to `team_sales`:

1. Is `integration.read` in `effectiveScopes`? If yes, and the check
   doesn't need to be resource-specific for this route, allow.
2. If the route does need it resource-specific: does any entry in
   `teams` whose `id` matches this integration's owning team include
   `integration.read`?
3. If not, check `directGrants` for an entry with
   `resourceType: "userIntegration"`, `resourceId` matching this
   integration's ID, and `scope: "integration.read"`.
4. None of the above → 403. No fallback to "well, do they have it on a
   different team" - a grant is either present at one of these three
   levels or it isn't.

### Example B: filtering a list/search endpoint

`SearchService.search()` — a query can span content from many
integrations across many teams. The permission object is resolved to an
**ID allow-list** *before* the search runs, not checked per result
afterward and not joined into the search query itself (see section 1 -
the search index itself must never need to join out to team/company data
to answer "is this allowed"):

1. From `teams`, collect every team ID where `search.read` is present.
2. From `directGrants`, collect every `resourceId` where
   `resourceType: "userIntegration"` and `scope` is `search.read` or
   `integration.read`.
3. Resolve step 1's team IDs to their integration IDs (a separate,
   already-permission-checked lookup - not a join inside the search
   query).
4. Pass the union of (3) and (2) to Elasticsearch/Postgres as an
   `inUserIntegrationIds` filter, the same mechanism
   `search.service.ts` already uses for the request-level
   `inUserIntegrationIds` parameter today.
5. If `effectiveScopes` includes a company-wide `search.read` with no
   team/resource qualifier (e.g. an admin), skip the filter entirely
   rather than building a redundant allow-list of everything.

### Example C: an action that changes the permission object itself

`POST /v1/team/:teamId/member` — adding a user to a team:

1. Check `team.manage` in `effectiveScopes`, or a `directGrant` scoped to
   this specific `teamId`.
2. On success, this is one of the mutation points that must invalidate
   and rebuild the *target* user's permission object (not the actor's) -
   a delete-then-recompute pattern: every place that can change someone's
   scopes clears their cached object and rebuilds it inline, in the same
   request, rather than leaving it stale until next login.

## 5. Open questions, not yet decided

- Whether `directGrants` needs its own separate array for company-wide
  vs. resource-scoped grants, or whether the single array with an
  optional `resourceId` (as modeled above) holds up once real usage
  patterns exist. No concrete case has required the split yet.
- Where the permission object gets cached (a table-as-cache pattern vs.
  Redis) and exact invalidation triggers beyond the team-membership
  example in section 3.
- The exact shape of the central scope registry and whether dev-mode
  validation (unused/undefined scopes) is worth building.
- How entitlements (feature/package permissions) actually get checked at
  request time, and whether that belongs in the same auth-normalization
  middleware step as this object or a fully separate one - deliberately
  out of scope for this document, but the seam between the two systems
  needs to be designed before either is built, not discovered afterward.
- Whether nested teams (section 2) get built alongside the rest of this
  system or genuinely later, given it's designed to be a additive,
  non-breaking change to the object shape either way.
