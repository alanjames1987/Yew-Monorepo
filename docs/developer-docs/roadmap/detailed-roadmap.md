# Detailed Roadmap

This page expands on the [simplified Roadmap](./README.md) with the reasoning, specifics, and open questions behind each item - grouped by version the same way. Nothing here is a separate plan; it's the "why" and "how" behind the simplified roadmap. Current status in short: V1 is done, V2's knowledge engine core has shipped on the homelab, and V3's organizations, teams, permissions, sign-up and invitations have shipped. The hosted service is running but not launched, and per-key permissions are still to do.

---

## V1 Details: Search and Homelab Deployment

### Why Elasticsearch Moved Into V1

*(Historical note: this decision was made when the search engine was
Elasticsearch. It was later migrated to OpenSearch - same architecture
and approach described below, different engine name. Mentions of
"Elasticsearch" in this section describe what was true at the time;
current-state descriptions elsewhere in this doc say OpenSearch.)*

The original roadmap scoped V1 around PostgreSQL full-text search only, with Elasticsearch deferred to a later version. In practice, a self-hosted homelab user judges the product by whether search actually works well - a worse search engine with a cleaner roadmap sequence isn't a better product. Elasticsearch, hybrid text+vector search, and the ranking-quality work below all shipped as part of V1 instead.

### Search Architecture, as It Exists Today

- **Hybrid search**: OpenSearch full-text relevance and vector similarity are merged via normalized-score-sum fusion (min-max normalize each engine's scores, then weighted-sum - this replaced an earlier reciprocal rank fusion approach), not compared on raw score (BM25 and cosine similarity aren't on a comparable scale). The text and vector sides are weighted equally (1:1). An earlier 3x vector weight, tuned under the old reciprocal rank fusion, was re-tested under score-sum fusion in November 2026 and made vector results crowd out exact keyword and identifier matches, so it was lowered to 1 (see [Search Architecture](/dev/backend/search-architecture)). Text alone under-uses semantic matches, vector alone loses exact-term precision.
- **Optional reranking**: a user can attach a Rerank Config to a search. The reranker's scores are min-max normalized and blended with the fusion scores as one more weighted signal, so strong fusion hits stay near the top while the reranker can reorder close calls.
- **Explicit Elasticsearch mapping**: the content index used to be dynamically mapped, which meant it silently inherited Elasticsearch's default `standard` analyzer - no stopword filtering at all. At small scale this didn't matter; once the corpus grew large and topically diverse, stray common words (`a`, `the`, `to`) in a boosted title field could occasionally outrank a real match, because they were rare enough *within that specific field* to get inflated relevance weight. The fix was an explicit mapping using the `english` analyzer (stopwords + stemming), plus `keyword`-only typing for ID fields (never full-text searched, so no reason to analyze them) and leaving free-form per-integration metadata unindexed entirely.
- **Metadata is never a ranking input.** Content metadata (e.g. a `category` field one integration happens to populate) is free-form and has no shared schema across integrations - using it for filtering or scoring would only work for whichever integration happens to populate that specific field, silently doing nothing for every other source. Metadata is for display only.
- **A hand-rolled OpenSearch migration system** (`src/migrations/opensearch/`), mirroring the existing TypeORM/Postgres migration system as closely as the two systems' capabilities allow: timestamped migration files with `up()`/`down()`, a ledger of applied migrations, and migrations running unconditionally at every boot (not a gate someone could leave off - see [Migrations](/dev/migration/)), via the same manual production CI job pattern. The one real asymmetry from Postgres: a mapping change on a live index isn't reversible in place, so a mapping migration creates a new physical index and swaps an alias rather than mutating anything - `down()` means "point the alias back," not "undo the mapping."
- **Embedding model choice is not fixed.** Multiple self-hosted (Ollama) and comparable models were benchmarked head-to-head against a real eval query set: `nomic-embed-text` (the original default), `qwen3-embedding:8b`, `qwen3-embedding:0.6b`, `mxbai-embed-large`, and `bge-m3`. `qwen3-embedding:8b` was chosen as the new default because it was the only model of the five that beat the `nomic-embed-text` baseline on *both* hit@1 and hit@3 at once (84.9% / 96.2%, later re-confirmed at 86.8% / 96.2%) - not because it scored highest on every individual metric. `qwen3-embedding:0.6b` actually had the single best hit@3 of anything tested (a perfect 100%), at roughly a seventh the size, but tied the baseline rather than beating it on hit@1 (83.0%) - worth keeping in mind as a much cheaper alternative if resource cost matters more than top-1 precision. This benchmarking approach - real eval set, side-by-side comparison, not a single theoretical pick - is the intended process for any future embedding or ranking change, not a one-time exercise.

### Vector Search Is Optional and Configurable

This is a direct consequence of the homelab deployment goal below: running an embedding model is real resource cost, and a Raspberry-Pi-class self-hoster shouldn't be forced into it just to get working search. OpenSearch text search alone (with the mapping/analyzer fix above) is the baseline; vector search and hybrid ranking are an opt-in improvement on top, for anyone who can and wants to run an embedding provider (self-hosted via Ollama, or a hosted API).

### Homelab Deployment

**Shipped.** A single, self-contained `docker-compose.yaml` (shown in full in [Install With Docker](/homelab/installation/docker)) with the five containers needed to run Canknowpy on someone's own hardware: Postgres, OpenSearch, Hatchet, the backend, and the frontend. The agent and web crawler are optional add-ons with their own compose files. This is deliberately distinct from any one person's actual homelab configuration (which mixes in unrelated services); the goal is a file someone with no prior Canknowpy-specific infrastructure can bring up as-is.

Two questions came up while building it:

1. **OpenSearch portability.** A real running homelab's OpenSearch setup has host-specific baggage (auth configuration, index namespacing to avoid collisions with unrelated services on the same cluster) that a shippable compose file can't assume. The backend now supports OpenSearch auth and a configurable index name, and the compose file runs its own OpenSearch container.
2. **Whether vector search ships enabled by default.** Vector search only runs once the user creates an embedding config (pointing at a local Ollama model or a hosted embedding provider). Without one, search is OpenSearch text search only.

---

## V2 Details: The MCP Server and the Agent

### The MCP Server Is Scoped to Knowledge Retrieval, Not Controlling Canknowpy

This is a narrower, more defensible scope than "an MCP server for Canknowpy" might suggest, and it's a deliberate choice: every tool it exposes is read-only and about *getting knowledge out*, never about managing integrations, users, or configuration. A read-only retrieval surface has a much smaller blast radius than a general control plane.

Shipped tool surface: `search`, `userIntegration.readMany`, `userIntegration.readOne`, `userIntegrationContent.readOne` (read a document's full content), and `user.me`. It is a thin protocol adapter over the same search and content-read logic the REST API uses, not a new retrieval engine - an agent doing "more complicated searches across knowledge" doesn't need fundamentally different primitives than a human typing into the search box, it needs to call the same `search` primitive multiple times in a reasoning loop, refining its query as it goes.

### Two Consumers, One Surface

1. **Canknowpy's own agent** - built as an MCP client against Canknowpy's own server, not a separate bespoke retrieval implementation. It answers one question at a time today; a multi-turn chat on top of it is parked while Canknowpy stays search first. This is a deliberate dogfooding choice: one well-tested tool surface improves both consumers at once, instead of maintaining two retrieval code paths that can drift apart.
2. **External AI assistants from other products** - for companies that want to plug their existing AI tooling (their own Claude/ChatGPT deployment, or other agents) directly into their Canknowpy knowledge base, without needing Canknowpy's own UI at all. This is what makes the MCP server valuable independent of whether anyone uses Canknowpy's search UI or its agent - it's a standalone value delivery mechanism, not just plumbing for the assistant.

### The Agent Needs Grounding, Not Just Retrieval

An agent answering from search results is not enough on its own for something positioned as a trustworthy knowledge engine - if the agent can produce an answer that isn't traceable back to a real source document, wrong or hallucinated answers undermine the whole premise. Citations back to source documents are a requirement of the feature, not a nice-to-have polish item added later.

### Summarization Was the Smallest of the Three New Capabilities

Search result summarization reuses the provider-routing pattern already built for embedding configs (LangChain adapters over OpenAI, Ollama, Voyage, Google GenAI, and Mistral AI - see `build-embeddings.ts`; Anthropic has no native embeddings API, so it isn't routed there). The chat-model equivalent, `build-chat-model.ts`, has the same shape and routes to OpenAI, Anthropic, Ollama, Google GenAI and Mistral AI. Summaries, the MCP server and the agent have all shipped.

---

## V3 Details: Permissions and the Unified Auth Model

### What Shipped Before Permissions, and What Still Waits for Them

The original plan put permissions before the MCP server, so the MCP server's auth would not need a throwaway model. In practice the MCP server shipped first, with the smallest auth story that works for a single-user or family homelab: user-scoped API keys and OAuth access tokens, each acting as its owning user. That covers external AI tools and Canknowpy's own agent connecting on behalf of one user. Access shared across people has since shipped: organizations, per-person permissions, and integrations shared with teams, which search follows. The hosted service has since shipped too, with sign-up creating a new organization for each account. What still waits is a credential with less than its owner's access (per-key permissions).

### API Keys Are First-Class Principals, Not Scoped Delegations

The API keys that ship today are user-scoped: a key authenticates as the user who created it, with the same access a session would grant, and has no permissions of its own. The initial framing considered here was an API key as a *narrower* delegation of whatever user created it (the GitHub personal-access-token pattern - a key can do less than its owner, never more). What's planned is different and simpler: an API key is assigned groups and permissions directly, the same mechanism used for a user, independent of who created it. There's no "is this narrower than its creator" relationship to validate, because there's no inheritance relationship at all - closer to how AWS IAM treats users and service principals as peers under the same policy-attachment mechanism, rather than one being a constrained view of the other.

### The Unified Auth-Principal Shape

Two authentication paths, one authorization shape:

1. **Cookie present** → look up the `User` → resolve their permission object.
2. **API key present** → look up the `ApiKey` → resolve its permission object (same shape as a user's).

This has shipped. `AuthorizationGuard` (and `McpAuthorizationGuard` for OAuth tokens) resolves a session cookie, an API key or an OAuth token to its user, then loads one `Caller`: the permissions that user holds in each organization. Every authorization check is written once, against that shape, with no branching on how the caller authenticated (see [Permission Recipes](/dev/backend/permission-recipes)). Because an API key resolves to its user today, it carries exactly that user's permissions. Giving a key its own narrower set is a change to how the `Caller` is loaded, not to any check.

The permission object turned out to be a flat list of permissions (`resource.action`, with `.others` for reaching other people's rows and `*` for everything) per person per organization, not role-based access control. Every member holds a baseline set from code; an admin turns on more; the owner holds `*`. Teams hold no permissions: they only decide whose integrations someone sees. Named roles (bundles of permissions) may come later, as a layer over the same list.

---

## V5 Details: Turnkey Identity and Infrastructure-as-Code

### Why This Is V5, Not Folded Into V4

V4's SSO/SAML and SCIM items were originally scoped as V4 Enterprise features, but they're identity/provisioning concerns, not infrastructure/compliance ones - V4 is genuinely about dedicated infrastructure and compliance certification. Moved here because V5 has an actual dependency reasoning V4 didn't: a Terraform provider needs the V3 permission API to be stable through real usage first, not still actively changing shape - building a provider on a churning API means constant breakage. SSO and SCIM don't strictly share that dependency, but they're the same customer profile and usually adopted together, so grouping them here tells a coherent "turnkey" story instead of three disconnected bullet points.

### SSO and SCIM Are Two Different Things, Usually Bought Together

SSO (SAML 2.0/OIDC) only answers "how does someone log in" - it doesn't create accounts or manage group membership. SCIM is the separate protocol that lets an IdP push user creation, deactivation, and group membership into Canknowpy automatically, mapping IdP groups to Canknowpy teams. Enterprises adopt both together almost universally, but they're distinct integrations, not one feature - worth keeping them named separately so neither gets silently assumed to cover the other.

SSO doesn't conflict with the existing "cookie sessions only, never JWT" decision ([Authorization](/dev/backend/authorization), chosen for instant remote logout) - it only changes how the initial login handshake happens. The session that results afterward is the same cookie-based session as any other login.

### Terraform Provider

A thin plugin over Canknowpy's own REST API (organizations, teams, members, integration sharing, permission grants), the same pattern already proven by products like Grafana - not a novel piece of infrastructure to invent. The one design implication worth carrying into API work now, even though the provider itself is a V5 deliverable: resources need a stable, human-meaningful identifier (a `slug`, not just a UUID) for `terraform import` and idempotent re-apply to work the way Terraform users expect.

### ACL Sync - A Real Fork, Not a Default

Whether Canknowpy should mirror a connected source's own ACLs (the way Glean does - inherit, don't own) rather than only using Canknowpy's own permission model, for integrations where the underlying source genuinely has its own access control (e.g. a domain-wide Google Workspace connection). This is explicitly *not* a committed V5 feature - it's the point at which it becomes worth reconsidering, because the customer sophisticated enough to want Terraform-managed provisioning and SCIM sync is the same customer who'd actually have a source-system ACL worth syncing from. See [Permissions](/dev/backend/permissions) for the full tradeoff (written for an earlier design, but the tradeoff still holds).

---

## Open Questions, Not Yet Decided

These are named explicitly so they don't get silently assumed one way or the other later:

- Whether summarization, the MCP server, and the agent stay self-hosted-available or become business-tier-only. All three ship in the self-hosted build today, and the [simplified roadmap](README.md#tiers) lists them in the self-hosted tier while noting that the long-term split is still open. MCP in particular has an argument for staying available to self-hosters, since a big part of its value (letting a company's own AI tooling plug into their knowledge) doesn't require Canknowpy's SaaS infrastructure at all.
- Which tools get added to the MCP surface beyond the shipped read-only set.
- Whether permissions get named roles (bundles an admin assigns) on top of the flat list, and when.
- Whether ACL sync (V5) gets built at all, versus staying a permanently
  rejected idea in favor of Canknowpy always owning its own permission model.
- The exact scope of the V5 Terraform provider - which resources it
  covers on day one versus later.
