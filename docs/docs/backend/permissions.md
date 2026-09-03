# Permissions

> **Status: proposed design, not yet implemented.** This describes the
> planned V2 permission system (see `docs/docs/roadmap/detailed-roadmap.md`
> — permissions is the prerequisite unlock for the MCP server and
> conversational assistant). Nothing in this document is live in the
> codebase today. It's written here rather than in `plans/` because it's
> intended to become the reference doc once built, not just a reasoning
> trail — but until it's implemented, treat every code sample as a
> proposal, not current behavior.
>
> **This document reflects two deliberate architecture pivots.** Earlier
> drafts proposed one dedicated, foreign-key-constrained join table per
> relationship type (`CompanyUser`, `TeamUser`, `CollectionTeam`, etc.) —
> replaced with a single, validated, generalized `permission_grant` table
> (see section 2, "Why generalized, not dedicated tables"). Earlier drafts
> also had the resulting permission object attached to the request and
> read directly by every service — replaced with the object being purely
> internal to `GrantService`, exposed only through two narrow methods
> (see section 3). If you're looking for either older design, it's in
> this file's git history, not here.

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
longer has one answer; it depends on which path was used to reach X.
Banning joins entirely removes that ambiguity structurally, not by
convention: a resource's API has no code path capable of returning
another resource's data, so there's nothing to review for later.

**Concrete example**: `UserIntegrationContent` has a foreign key to
`UserIntegration`, which can be shared into a team via a Collection —
`UserIntegration` → `Collection` → `Team`, not owned by a team directly.

- `GET /v1/user-integration-content/:id` returns `userIntegrationId` as a
  plain string. It does **not** return the integration's name, which
  collections it's in, or anything else about it — even though that data
  is one lookup away and would be convenient to include.
- To find out anything about that integration, the caller makes a
  *separate* call: `GET /v1/user-integration/:id`. That call re-checks
  permissions independently — against the integration's own authorization
  logic, not "well, they could already see a piece of its content."
- This holds at every hop. Reading a `Collection` never returns its
  `Team`s' fields inline; reading a `Team` never returns its `Company`'s
  fields inline.

**Accepted cost**: a caller walking content → integration → collection →
team → company makes five separate, independently-authorized requests
instead of one joined query. That's the price of the guarantee that
access never travels across a foreign key implicitly.

This rule holds regardless of how relationships are stored (section 2) —
it's about API surface, not schema.

## 2. Storage: one generalized, validated relationship table

### Why generalized, not dedicated tables

The earlier design used one FK-constrained join table per relationship
type: `CompanyUser`, `TeamUser`, `CollectionTeam`,
`CollectionUserIntegration`, plus a one-off `PermissionGrant` table for
exceptions. That gave real database-enforced referential integrity, at
the cost of: a new table/migration/API/service for every new relationship
type, N separate implementations of what's conceptually one operation
("relate A to B with these scopes"), and a real risk of those N
implementations drifting from each other over time (different validation,
different filtering, different edge-case handling).

The deciding factor: **Yew doesn't yet know how its resource graph will
grow.** It's a young product, still adding customers and features, and
the actual shape of future relationships isn't known today. Committing to
N dedicated tables now optimizes for a stable domain model this project
doesn't have yet.

The generalized alternative — one relationship table, validated by a
typed model rather than left as an untyped bag of IDs — gives up
DB-enforced foreign keys in exchange for something that matters more at
this stage: **a single, centralized, structurally-enforced path for
creating any relationship in the system.** This isn't just "one API is
more convenient than five" — it's a materially stronger constraint than
that. With dedicated tables, nothing stops a future contributor from
adding a new table and querying it directly, bypassing whatever
central service exists, because the raw table is still there to reach
for. With one generalized table, there's nothing else to reach for — the
constraint is structural, not a convention someone has to remember to
follow. That's the same "platform-enforced correctness over team
discipline" principle this project already leans on elsewhere, applied to
the schema itself rather than to code review.

The explicit tradeoff being accepted: no database-enforced foreign keys
on either side of a relationship, and no automatic cascade deletes — both
addressed below, not ignored.

### The `permission_grant` table

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `subjectType` | string | Currently only `"user"`; `"apiKey"` once API keys exist as principals (see "Principals" in section 3). |
| `subjectId` | uuid | |
| `resourceType` | string | `"company"`, `"team"`, `"collection"`, `"userIntegration"`, `"embeddingConfig"`, ... |
| `resourceId` | uuid | |
| `scope` | string | **One scope per row, not an array.** A subject with three scopes on one resource is three rows, not one row with a three-element array. |
| `provenance` | string | `"manual"` today; a future `"synced:google-workspace"` etc. - same purpose the old per-table `source` field served, renamed to avoid colliding with `subjectType`/`resourceType`. |
| `grantedBy` | uuid, nullable | Who created this grant, if a person did. |
| `createdAt`/`updatedAt`/`deletedAt` | timestamps | Standard soft-delete - see "Why one scope per row" below for why this matters more here than elsewhere. |

Unique constraint: one active row per `(subjectType, subjectId,
resourceType, resourceId, scope)` where `deletedAt IS NULL` - a specific
scope on a specific relationship either exists once, or doesn't exist.

#### Why one scope per row

An array can only tell you that a set of scopes changed at some point -
it can't tell you *which* scope was added or removed, or when. One row
per scope makes every grant and every revocation its own auditable fact:
soft-deleting a single row records exactly when that one scope was
removed, independent of any other scope the subject still has on the
same resource. This is also most of the way toward the "audit logs (all
actions logged)" requirement already planned for V4 - a side effect of
choosing this shape now, not separate work later.

### What keeps this from being an untyped bag of IDs

A generalized table without governance is exactly the anti-pattern this
project already rejected once (the AWS IAM ARN-as-unvalidated-string
comparison). The difference here is deliberate: **generalized storage,
governed by a typed relationship model**, not a free-for-all.

- A code-level registry (extending the already-planned central scope
  registry, not a new system) defines which `(subjectType, resourceType)`
  pairs are legal, and which scopes are valid for each pair. `user` →
  `company` is legal; a nonsensical pair like `collection` → `user` isn't,
  and the registry rejects it at write time.
- **`GrantService` is the only thing that ever reads or writes
  `permission_grant`.** No other service or repository touches this table
  directly - this is what makes the "one structural path" property above
  actually true, not just aspirational.
- `GrantService` performs, at write time, everything a foreign key would
  otherwise give for free: confirming the subject exists, confirming the
  resource exists, confirming both belong to a consistent tenant/company,
  confirming the relationship type is legal per the registry, confirming
  the requested scopes are legal for that relationship type. This is real
  additional application-level work the old design got from Postgres for
  free - concentrated in one service instead of duplicated across many,
  but not eliminated.

### Ownership is not part of this system

Not everything becomes a grant. There's a real distinction between
**ownership** (a fixed, structural, 1:many property of a resource - who
created it, who's billed for it) and **access** (a flexible, evolving,
many-to-many relationship - who can currently see or use it). Ownership
stays exactly what it was in the earlier design: conventional,
FK-constrained columns, unaffected by this pivot.

**`UserIntegrationEntity`** and **`EmbeddingConfigEntity`** only have
`userId` in the codebase today - confirmed by reading both entities
directly. `EmbeddingConfigEntity` ownership moves to
`embedding_config.companyId` (an embedding config usually represents a
centrally-billed provider credential, not something an individual
employee owns). `UserIntegrationEntity` needs three nullable fields to
cover both integration-authorization models:

1. **Self-service**, individually authorized - personal Gmail, personal
   Notion. The credential can only be created by the account holder.
2. **Admin-provisioned**, domain-wide - Google Workspace via domain-wide
   delegation, a company Slack workspace. One admin action authorizes
   access to many people's data; concretely, one `UserIntegration` row
   per known domain member, not one row for the whole domain.

- `userId` - set when this row is known to belong to a specific Yew
  account.
- `companyId` - set when the company holds administrative/revocation
  authority over the credential (self-service: null; admin-provisioned:
  set).
- `externalUserId` - set when the *provider type* has an inherent
  external-identity concept (Gmail: every message has a mailbox owner;
  FTP: a login credential isn't a person) - independent of the other two.

| `userId` | `companyId` | `externalUserId` | Meaning |
|---|---|---|---|
| set | null | set | Self-service Gmail - individual owns it entirely |
| set | null | null | Self-service FTP - individual owns it, no external identity concept |
| null | set | set | Domain-wide Workspace row for an employee not yet matched to a Yew account |
| set | set | set | Domain-wide Workspace row matched to a known Yew user |
| null | set | null | Company-managed resource with no per-person identity at all |
| null | null | - | Invalid - no owner, must be rejected |

**Still open**: when an unmatched domain-wide row (`userId: null`) is
later matched, does `userId` get backfilled onto that *same* row
(preserving its content's history)? Backfilling in place is the obvious
answer; the actual matching mechanism isn't designed yet.

Also unaffected by this pivot: `team.companyId`, `collection.companyId`,
and `team.parentTeamId` (the self-referencing, one-level-capped nesting
field) all remain ordinary foreign keys - they're structural ownership,
the same category as `UserIntegration.companyId`, not the flexible access
layer.

`UserIntegrationEmbeddingConfigEntity` (the existing table attaching an
embedding config to an integration - already built, not a gap) stays a
conventional FK-constrained join table too, for the same reason: it's a
fixed *composition* relationship ("this config produces embeddings for
this integration"), not an *access* relationship that needs to flex as
the org grows.

### Cascade deletes - the real cost of this decision, planned explicitly

Because `permission_grant` can't have a real foreign key to any specific
resource table, deleting a resource doesn't automatically clean up grants
that reference it. This has to be built deliberately, as an enumerable,
bounded checklist - not left as an open risk:

Every resource-owning service's delete path must call
`GrantService.deleteAllInvolving(resourceType, resourceId)` (covering the
resource both as a grant *subject* and as a grant *target*) as the last
step of its own deletion:

- `UserService.deleteOne()`
- `CompanyService.deleteOne()`
- `TeamService.deleteOne()`
- `CollectionService.deleteOne()`
- `UserIntegrationService.deleteOne()`
- `EmbeddingConfigService.deleteOne()`

Six known call sites today. Bounded and auditable - the risk is "did
someone add a seventh resource type and forget the hook," which is a
one-line checklist item for any future PR adding a deletable resource
type, not an open-ended integrity problem.

### New/modified APIs

| API | Notes |
|---|---|
| `GrantController` (`/v1/grant`) | The one centralized API for every relationship in the system - create/read/delete, filterable by `subjectType`/`subjectId`/`resourceType`/`resourceId`. Replaces what would otherwise have been `UserCompanyController`, `UserTeamController`, `CollectionUserIntegrationController`, `TeamCollectionController`, and `PermissionGrantController` as five separate near-identical APIs. |
| `CompanyController` (`/v1/company`) | Standard CRUD on the resource's own fields (`name`). Membership is a grant, not part of this API. |
| `TeamController` (`/v1/team`) | Standard CRUD; `parentTeamId` optional on create. |
| `CollectionController` (`/v1/collection`) | Standard CRUD, company-owned. |
| `UserIntegrationController` (existing) | Add `companyId`/`externalUserId` to create/update DTOs (`userId` already exists). Changing `companyId` (a user granting their integration to their company) needs its own explicit check - it's a different action from a company admin later granting a team access to it via `GrantController`. |
| `EmbeddingConfigController` (existing) | `userId` → `companyId` (ownership change, not an addition). |
| A "my permissions" endpoint (e.g. `GET /v1/me/permissions`) | The frontend needs some way to read the current user's own effective scopes to render UI conditionally - nothing else provides that. |

### Gaps this raised, and where they stand

- **Company bootstrap - resolved.** Every signup creates a company,
  always, no exception. A self-hosted/homelab user is simply the sole
  member and admin of a one-person company - this is why
  `embedding_config.companyId` works uniformly for a homelab user and a
  thousand-person business with no special case.
- **Orphaned resources on revocation - still open.** If a grant is
  deleted, what happens to in-flight state (e.g. a search result someone
  had open)? Likely "nothing retroactive, just stops being visible on the
  next permission check," but not decided.
- **The object-builder itself - resolved.** This is `GrantService`
  (section 3) - the single place `permission_grant` rows get resolved
  into checkable data, and the only thing ever allowed to do so.
- **The user→company grant mechanic - concrete, not abstract.** "A user
  grants their integration to the company" is `GrantService` creating a
  `permission_grant` row with `subjectType: "company"`,
  `resourceType: "userIntegration"` (or the reverse direction, depending
  on how the model settles - see open questions). What's still open is
  what UI/API action actually triggers it, and whether it's reversible.
- **Join-table naming is now moot.** The earlier alphabetical-ordering
  question (`CompanyUser` vs. `UserCompany`, etc.) doesn't apply anymore
  - those tables no longer exist as separate entities; every relationship
  is a row in `permission_grant` differentiated by `resourceType`. One
  naming question resolved by the storage change itself, not decided
  separately.

## 3. The permission object - internal to `GrantService`, not exposed

**No service other than `GrantService` ever reads this object.** Earlier
drafts of this document had the object attached to the request and read
directly by every downstream service (`teams[]`, `effectiveScopes`, etc.
inspected inline). That's been tightened: the object is now purely
`GrantService`'s own internal cache, built from `permission_grant` rows,
used to answer the two methods below. Every other service interacts with
authorization exclusively through those two methods - never by reading
permission data itself. This is a stronger version of the same
abstraction-boundary principle already in this document: not just
"storage can change without touching read logic," but "the read
*representation* can change too," since nothing outside `GrantService`
depends on its shape at all.

**This depends on `GrantService` staying an in-process NestJS provider,
not a separately-deployed service.** The two-method pattern below is
essentially free (function calls) as an in-process dependency; it becomes
two real network round-trips per authorization check if `GrantService`
is ever split out as its own service. Worth stating as an explicit
assumption now, so it isn't silently violated by an unrelated future
infrastructure decision.

### `GrantService`'s two methods

```ts
// Single-resource action checks - "can this principal do X to this
// specific thing" (or company-wide, if resourceType/resourceId are
// omitted). Returns a plain boolean, nothing else.
canPerform(
  principal: { type: 'user' | 'apiKey'; id: string },
  scope: string,
  resource?: { type: string; id: string },
): Promise<boolean>

// List/search endpoints - "what can this principal see." Returns a base
// query fragment (an ID allow-list, or an equivalent TypeORM query
// fragment) that the calling service extends with its own additional
// filters (date ranges, text search, pagination) - never replaces.
getAccessQuery(
  principal: { type: 'user' | 'apiKey'; id: string },
  resourceType: string,
  scope: string,
): Promise<{ unrestricted: true } | { unrestricted: false; resourceIds: string[] }>
```

The return type is deliberately not just `resourceIds: string[]` - an
empty array and "no restriction at all" (company-wide access) are
opposite answers, and collapsing them into the same shape would force
every caller to special-case "empty means unrestricted, or does it mean
no access?" itself. `unrestricted` makes that an explicit, unambiguous
branch instead.

These are two independent methods, not a required sequence. A
single-resource action (delete a team) only ever needs `canPerform` -
there's no query to build. A list endpoint only ever needs
`getAccessQuery` - an empty result *is* the "no access" answer for
filtering purposes, with no separate yes/no call needed first.

### The internal cache, still worth documenting

`GrantService` still needs *some* internal representation to make
repeated `canPerform`/`getAccessQuery` calls fast rather than re-querying
`permission_grant` every time. Unlike the durable storage (one scope per
row, for audit granularity - see section 2), this cache can denormalize
freely, since it's rebuilt from storage and doesn't need to preserve
row-level history itself - grouping every scope a principal has on a
given resource together is the natural, efficient shape for lookups.

It carries its own version number, so it can be evolved like an internal
API - `GrantService` itself can branch on `version` if this internal
shape changes, though since nothing outside `GrantService` depends on it
anymore, this matters far less than it did when the object was shared.

```jsonc
{
  "version": 1,
  "principalId": "usr_01h8z9k2",
  "principalType": "user",           // "user" | "apiKey" — see Principals below
  "computedAt": "2026-09-02T02:41:00Z",

  // The one exception to the uniform shape below - global scopes have no
  // resourceId to key on.
  "global": { "scopes": [] },

  // Every resource type follows the same shape: an array of
  // { resourceId, scopes }. Company is an array, not a singular object -
  // a user can belong to more than one company. Entries here are
  // resolved from permission_grant at build time and merged regardless
  // of how access was derived (direct grant, or via a Team/Collection
  // resolution) - checking code only needs "do they have it," never "how
  // did they get it."
  "company": [
    { "resourceId": "cmp_acme", "scopes": ["search.read"] }
  ],
  "team": [
    { "resourceId": "team_sales", "scopes": ["search.read", "integration.read"] }
  ],
  "userIntegration": [
    { "resourceId": "ui_finance_drive", "scopes": ["integration.read"] }
  ],

  // Flattened union of global.scopes + every entry's scopes across every
  // resource-type array above. The fast "does this principal have X
  // anywhere" check.
  "effectiveScopes": ["search.read", "integration.read"]
}
```

Additional resource-type keys (`collection`, `embeddingConfig`) get added
the same way, as needed, not all committed up front.

### Design decisions worth stating explicitly

- **Scopes are `resource.action` strings** (e.g. `integration.read`,
  `team.manage`). A central scope registry validates that every scope
  referenced by a route actually exists, and (extended per section 2)
  that every `(subjectType, resourceType)` pair used in a grant is legal.
- **Additive only, no explicit deny.** The effective permission for a
  scope is "does it appear anywhere in the object," full stop - highest
  access wins, matching GitHub's model rather than AWS IAM's layered
  allow/deny evaluation. Revisit only if a real case for a deny path
  shows up - don't add it speculatively.
- **`provenance` on every grant**, even though nothing writes anything
  but `"manual"` today - this is what makes a future permission-sync
  integration (mirroring a connected source's own ACLs, the way Glean
  does) additive later rather than a redesign.
- **Nested teams**: `parentTeamId` exists on every team now, always
  `null`. When nesting is turned on, it's capped at one level (a team
  with a parent cannot itself be a parent) - a cycle would require a
  third hop the cap makes structurally impossible, so no cycle-detection
  logic is needed.
- **Not included here on purpose**: feature/package entitlements. A
  separate system, checked at a handful of feature-gate boundaries
  company-wide, not per-resource per-request like this object.

### Principals: users and API keys are checked identically

A request is authorized either by a session cookie (a user) or an API
key. Both resolve, via an auth-normalization step, to the same
`{ type, id }` principal shape `canPerform`/`getAccessQuery` accept -
only how that principal was resolved differs. An API key is a
first-class principal, grantable access exactly like a user
(`subjectType: "apiKey"` in a `permission_grant` row), not a scoped
delegation of whichever user created it. This is why building this
correctly matters before the MCP server exists: an MCP client
authenticates with an API key, and needs to go through the exact same
`GrantService` calls a logged-in user's requests do - there's no separate,
thinner path for it.

## 4. Using `GrantService`: checking a request

A few concrete examples of how a route calls the two methods from
section 3. No route reads permission data directly - every check is one
of these two calls.

### Example A: reading a single resource by ID

`GET /v1/user-integration/:id` — checking `integration.read` for a
specific integration shared into `team_sales` via a Collection (the
owning user or company granted it, an admin put it in a Collection, the
Collection is assigned to `team_sales`):

```ts
const allowed = await grantService.canPerform(
  { type: 'user', id: principalId },
  'integration.read',
  { type: 'userIntegration', id: integrationId },
);
if (!allowed) throw new ForbiddenError();
```

`canPerform` is responsible for resolving every path that could grant
this - a direct grant on the integration itself, or one resolved through
a Collection assigned to one of the principal's teams. The caller doesn't
know or care which path matched; that resolution is entirely internal to
`GrantService`.

### Example B: filtering a list/search endpoint

`SearchService.search()` — a query can span content from many
integrations. `getAccessQuery` resolves an **ID allow-list** *before* the
search runs, never joined into the search query itself (see section 1):

```ts
const access = await grantService.getAccessQuery(
  { type: 'user', id: principalId },
  'userIntegration',
  'search.read',
);
if (!access.unrestricted) {
  // pass access.resourceIds to Elasticsearch/Postgres as
  // inUserIntegrationIds - the same mechanism search.service.ts already
  // uses for the request-level inUserIntegrationIds parameter today.
}
// access.unrestricted === true -> admin-style company-wide access,
// skip the filter entirely rather than resolving a redundant allow-list.
```

A request can optionally narrow further with an explicit `inCollectionIds`
filter (the finance-team example - searching only the "payroll expense"
collection) - the calling service intersects that with `resourceIds`
itself; `getAccessQuery` doesn't need to know about it.

### Example C: an action that changes the underlying grants

`POST /v1/grant` — a company admin granting `team_sales` access to a
collection:

```ts
const allowed = await grantService.canPerform(
  { type: 'user', id: actorId },
  'team.manage',
  { type: 'team', id: 'team_sales' },
);
if (!allowed) throw new ForbiddenError();

await grantService.grant(/* subject, resource, scope */);
```

`grant()` (and its counterpart `revoke()`) are the only way any
`permission_grant` row is ever written - internal to `GrantService`, same
as everything else in section 3. On success, `GrantService` invalidates
its own internal cache entries for every affected principal (every member
of `team_sales`, not just the actor) - the delete-then-recompute pattern:
a mutation clears the affected principals' cached data and lets it
rebuild lazily on their next `canPerform`/`getAccessQuery` call, rather
than leaving it stale.

## 5. Open questions, not yet decided

- **The exact shape/location of the relationship-model registry** (which
  `(subjectType, resourceType)` pairs are legal, and their valid scopes)
  - whether it's pure TypeScript config or needs its own introspectable
  table for tooling/admin UI purposes later.
- **Indexing/performance strategy for `permission_grant`.** One table now
  serves what would have been six independently-indexable tables -
  needs a real indexing plan (likely a composite index on
  `(resourceType, resourceId)` and another on `(subjectType, subjectId)`)
  before this is built, not discovered under load.
- Where `GrantService`'s internal cache actually lives (in-memory,
  a table-as-cache pattern, or Redis) and exact invalidation triggers
  beyond the `grant()`/`revoke()` example in section 4.
- How entitlements (feature/package permissions) actually get checked at
  request time, and whether that belongs in the same auth-normalization
  middleware step as this object or a fully separate one - deliberately
  out of scope for this document, but the seam needs designing before
  either system is built.
- **The unmatched → matched backfill mechanism** for admin-provisioned
  `UserIntegration` rows (section 2) - how/when `userId` actually gets
  set once someone signs up.
- **Whether the user→company grant is reversible**, and what UI/API
  action actually triggers it.
- **ACL sync** (mirroring a connected source's own ACLs rather than
  owning permissions independently, the way Glean does) - not designed
  here. Flagged as worth reconsidering at V5, once SSO/SCIM-scale
  organization management exists - see `docs/docs/roadmap/README.md`'s
  V5 section. Not a rejection, just not now.
- **A Terraform provider for these resources** (V5) would want a stable,
  human-meaningful identifier per resource (a `slug`) for
  `terraform import`/idempotent re-apply to work - worth keeping in mind
  when these entities are actually built.
