# Architecture

Welcome to Canknowpy! This document provides a high-level overview of how the system works. If you're new to the project, start here before diving into specific component documentation.

**There is a lot in this document, so feel free to skip around.**

## What Is Canknowpy?

Canknowpy is a **privacy-focused personal search engine** that aggregates data from your external services (Gmail, Google Calendar, Jellyfin, your own websites via a crawler, FTP servers, etc.) and makes it all searchable in one place. Think of it as "Google search for your personal data", but you own the data and control who can access it.

**Key Features:**
- Search across all your connected services simultaneously
- Privacy-first: self-hosted, you control your data
- Plugin architecture: add new data sources without changing core code
- Background synchronization with external services
- Session-based authentication for immediate security control
- An MCP server so AI assistants can search your indexed content

## Core Architectural Principles

Canknowpy is built on several key principles that guide all technical decisions:

### Privacy and Security First

Users trust us with their most sensitive data. Security drives these decisions:
- Cookie-based sessions (not JWT) for immediate logout capability
- Self-hosted: your data stays on your own server
- Remote logout: instantly invalidate sessions when needed

### Plugin Architecture

Integrations (Gmail, Google Calendar, Crawler, FTP, Jellyfin, etc.) are self-contained plugins:
- No integration knows about the core application
- Each integration is independent and can be developed separately
- Adding a new integration doesn't require changing core code
- Integrations communicate through well-defined interfaces

### Monolithic Backend

The core is one NestJS backend application with one PostgreSQL database, not a set of microservices. It is simpler to develop, deploy, and reason about, and session-based auth fits a monolith well.

The same backend image can run in three ways, set by the `PURPOSE` env var: unset (the default) runs the HTTP API and the integration workers in one container, `api` runs only the HTTP API, scheduling and result ingest, and `integration` runs only the integration task worker, which has no database or OpenSearch access and reaches backend data through an internal worker API. The optional agent service (see below) is a separate process.

### Consistency Through Constraints

Small teams need systems that enforce order automatically:
- PostgreSQL enforces data consistency (foreign keys, constraints, schemas)
- TypeScript provides compile-time type safety
- Strict coding standards reduce cognitive load
- Everything has one clear way to do it

### Self-Hosted First

Canknowpy runs on your own hardware:
- No mandatory cloud dependencies
- Docker containers for deployment
- Resource-efficient design

## System Architecture

### High-Level Components

```
┌─────────────────────────────────────────────────────────────────┐
│                         User's Browser                          │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │          Svelte Frontend (port 5173 in dev, 3000 in Docker)│  │
│  │  • Search   • Integrations   • Configs   • Sessions        │  │
│  └───────────────────────────────────────────────────────────┘  │
└────────────────────┬──────────────────────────────────────────┬─┘
                     │ HTTP/REST API                            │ Session cookie
                     │                                          │ (connect.sid)
┌────────────────────▼──────────────────────────────────────────▼─┐
│              NestJS Backend (port 8443)                         │
│                                                                 │
│  Auth / Users / Sessions     Search API (OpenSearch hybrid)     │
│  Configs (embedding, RAG,    MCP server (/mcp)                  │
│  agent, rerank, citation)    Internal worker API                │
│                                                                 │
│  Integration System: about 30 integrations, each a plugin in    │
│  backend/src/integration/                                       │
│  Polling System: scheduler (cron) + task runner (Hatchet)       │
└──────────────┬────────────────────────┬────────────────┬────────┘
               ▼                        ▼                ▼
┌─────────────────────────────┐ ┌───────────────┐ ┌──────────────┐
│ PostgreSQL                  │ │  OpenSearch   │ │   Hatchet    │
│ users, integrations,        │ │ content index,│ │ task queue   │
│ content, configs, sessions, │ │ chunk index,  │ │ (hatchet-    │
│ MCP tokens, credential      │ │ vector indexes│ │ lite, stores │
│ refresh locks               │ │               │ │ its state in │
└─────────────────────────────┘ └───────────────┘ │ Postgres)    │
                                                  └──────────────┘

Optional: agent service (agent/), calls the backend's MCP server
Optional: headless-crawler + yew-proxy, used by the Crawler integration
```

The basic homelab install is five containers: postgres, opensearch, hatchet, backend, frontend (see [Install With Docker](/homelab/installation/docker)). The agent and the web crawler are add-ons with their own compose files (see [Agent](/homelab/add-ons/agent) and [Web Crawler](/homelab/add-ons/web-crawler)).

### Data Flow

#### 1. User Authentication Flow

```
User → Frontend → Backend
                    ↓
                PostgreSQL (user and session tables)
                    ↓
                Set Cookie → Frontend → User
```

1. User submits credentials
2. Backend validates against PostgreSQL
3. Backend creates session in PostgreSQL
4. Backend sets the session cookie
5. All subsequent requests include cookie
6. Backend validates session on each request

#### 2. Integration Authorization Flow (OAuth)

```
User → "Connect Gmail" → Backend
                            ↓
                    Generate OAuth URL
                            ↓
                    Redirect to Google
                            ↓
                    User grants access
                            ↓
                    Google redirects back
                            ↓
                    Exchange code for tokens
                            ↓
                    Store tokens in user_integration.credentials
```

#### 3. Data Synchronization Flow

```
Cron (every 1 min) → Create "start" task
                            ↓
                    Task runner (Hatchet)
                            ↓
                    Load Integration Plugin
                            ↓
                    Run Task (e.g., fetch emails)
                            ↓
            ┌───────────────┴────────────────┐
            ▼                                ▼
    New Tasks (pagination)          Output (email data)
            │                                │
            └────→ Queue              Save to PostgreSQL
                                    (user_integration_content)
                                             ↓
                                    Index into OpenSearch
```

Tasks spawn more tasks recursively until all data is synced.

#### 4. Search Flow

```
User → Search Query → Backend
                        ↓
                Parse & sanitize query
                        ↓
        OpenSearch BM25 on the content index
        + OpenSearch BM25 on the chunk index
        (+ vector search, if an embedding config is selected)
                        ↓
            Fuse, rank & filter results
                        ↓
            Return to Frontend → User
```

## Major Components

### Backend (NestJS)

**Location:** `backend/`

The backend is a NestJS monolith that handles all API requests, authentication, integration management, and background data synchronization.

**Key Modules:**

**Session Module** (`src/v1/user-session/`)
- Session management (create, validate, delete)
- Cookie-based sessions

**User Module** (`src/v1/user/`)
- Signing up (an account plus the organization it owns), accounts from invitations, and the `user:create` CLI
- Password hashing with Argon2
- User profile management
- Active session management

**Integration Module** (`src/integration/`)
- Dynamic integration loading
- OAuth endpoint (unified for all integrations)
- Integration instance management
- See: [Writing Integrations](../integration/writing-integrations.md)

**Polling Module** (`src/integration/_polling/`)
- Scheduler that creates `start` tasks for integrations that are due
- Task runner backed by Hatchet, with priority-based scheduling
- Integration task execution
- Idempotency checking
- See: [Integration Idempotency](../integration/idempotency.md)

**Search Module** (`src/v1/search/`)
- Query parsing and validation
- Hybrid search: every search runs BM25 against both the OpenSearch content index and the chunk index and fuses the two; vector similarity is added when the request includes an embedding config
- Result ranking and filtering, empirically tuned against a real eval query set, see the [Roadmap](../roadmap/README.md)
- RAG summaries and agent answers (`GET /v1/search/rag`, `GET /v1/search/agent`)

**MCP Server** (`src/mcp/`)
- Exposes search and content reading as MCP tools at `/mcp`
- Used by AI assistants and by the agent service

### Agent Service

**Location:** `agent/`

An optional, separate service. It answers a search by running its own searches through the backend's MCP server and writing an answer from what it finds. The backend reaches it through `AGENT_SERVICE_URL`. On the homelab it is added with its own `agent.yaml` compose file, see [Agent](/homelab/add-ons/agent).

### Frontend (Svelte)

**Location:** `frontend/`

Client-side Svelte single-page application (not server-side rendered) for the user interface.

**Key Pages:**

- `/` - Home
- `/login` - Authentication
- `/sign-up` - Sign up: the first account on a new install, or anyone when `ALLOW_SIGNUP` is on (`/bootstrap` redirects here)
- `/invite/:id` - An invitation: sign up or log in, then accept or decline
- `/search` - Main search interface
- `/search-query` - Search history
- `/integration`, `/user-integration`, `/user-integration/:id` - Browse integrations and manage connected services (OAuth and credential-based)
- `/embedding-config`, `/rag-config`, `/agent-config`, `/rerank-config`, `/citation-config` - Configure vector embeddings and LLM-backed features
- `/user-setting` - The user's search default configs
- `/task` - Integration task status
- `/api-key` - API keys
- `/user-session` - Active session management
- `/user` - The user's own profile
- `/users` - People in the organization, and inviting more
- `/organization`, `/organization/:id` - Organizations, their members and permissions
- `/team`, `/team/:id` - Teams inside an organization
- `/oauth-consent`, `/oauth-register`, `/oauth-approve` - OAuth flows for MCP clients

**Authentication:**
- Cookie-based (automatically sent with every request)
- Redirects to `/login` on 401 responses
- No client-side token management needed

### Database (PostgreSQL)

**Core Tables:**

**`user`**
- User accounts
- Email, name, hashed password
- Created/updated timestamps

**`user_session`**
- This is used to lookup sessions for users, locations, etc.
- Think of this more as logging of sessions
- Session ID, user ID
- Expiration, last accessed timestamp
- IP address, user agent

**`user_integration`**
- User's connected services (Gmail, Slack, Jira, Crawler, FTP, etc.)
- Credentials (OAuth tokens, passwords, API keys) in the `credentials` JSONB column
- Integration domain, status
- Sync state (last history ID, etc.)

**`user_integration_content`**
- Actual synced data (emails, messages, files)
- JSONB content field (integration-specific structure)
- External ID (idempotency key)
- External timestamp (when created in source system)

See: [Entity Standards](../backend/data-storage/entity.md)

### Search Index (OpenSearch)

OpenSearch holds the search indexes built from `user_integration_content`: a document-level content index, a chunk index, and vector indexes for each embedding config. Index mappings are explicit and managed by their own migrations (`backend/src/migrations/opensearch/`). Postgres stays the source of truth, so the OpenSearch indexes can be rebuilt from it.

### Session Store

Sessions are in two Postgres tables. `session` is what each request's cookie is checked against. `user_session` is for finding a user's sessions, so they can see and manage all of them from one place.

Postgres also holds the lock that stops concurrent tasks from refreshing the same OAuth token at once (`backend/src/common/credential/`).

See: [Authorization](../backend/authorization.md)

### Task Queue (Hatchet)

Background task processing for integration data synchronization runs on Hatchet (hatchet-lite), through `TaskRunnerService` (`backend/src/integration/_polling/task-runner.service.ts`):
- Priority queue (new data fetched before backfill)
- Concurrency limits enforced by the Hatchet engine across all workers
- The backend connects with the `HATCHET_CLIENT_TOKEN`, `HATCHET_CLIENT_HOST_PORT`, `HATCHET_CLIENT_TLS_STRATEGY` and `HATCHET_CLIENT_API_URL` env vars

### Integrations (Plugins)

**Location:** `backend/src/integration/*/`

Each integration is a self-contained plugin:

**Structure:**
```
backend/src/integration/gmail/
├── src/
│   └── main.ts           # Integration implementation
├── test/                 # Tests (*.spec.ts)
├── manifest.json         # Metadata (domain, name, version, auth type, fields)
├── strings.json          # UI strings
├── icon.png
└── package.json          # Package metadata only
```

Every integration's npm dependencies (for example `googleapis` for Gmail) are installed from `backend/package.json`. An integration's own `package.json` isn't installed separately.

There are about 30 integrations. Browse them in `backend/src/integration/`, or on the [Browse Integrations](/homelab/integrations/browse-integrations) page.

**Responsibilities:**
- Authenticate with external service (OAuth or credentials)
- Define task types (start, list, download, etc.)
- Execute tasks and return output + new tasks
- Handle pagination, error recovery, rate limiting

**Key Concept:** Integrations know nothing about the core application. They receive credentials and return data. The core application handles storage, queueing, and orchestration.

See: [Writing Integrations](../integration/writing-integrations.md)

## Key Design Decisions

### Why PostgreSQL Over MongoDB?

**Decision:** Use PostgreSQL as the source of truth for all data.

**Rationale:**
- Enforces consistency (foreign keys, constraints, schemas)
- Prevents "bad data practices" common in NoSQL
- Small teams need databases that enforce order automatically
- TypeORM provides excellent PostgreSQL support

See: [Why Postgres](../what-we-picked/why-postgres)

### Why Cookie Sessions Over JWT?

**Decision:** Use cookie-based sessions, never JWT.

**Rationale:**
- **Remote logout is critical** - Can terminate sessions instantly
- JWT cannot be revoked before expiration (24-hour vulnerability window)
- Privacy focus requires immediate access control
- Central session store provides audit trail

See: [Authorization](../backend/authorization.md)

### Why Monolith Over Microservices?

**Decision:** Single NestJS application, not microservices.

**Rationale:**
- Simpler to develop and deploy
- Small team doesn't need microservice complexity
- Session-based auth works perfectly for monoliths
- Monoliths are easy to deploy on local systems
- Can always split later if needed (YAGNI)

### Why Task-Based Integration Architecture?

**Decision:** Integrations use recursive task spawning, not batch jobs.

**Rationale:**
- Handles pagination naturally (each page spawns next page task)
- Priority queue ensures new data fetched quickly during backfill
- Granular error handling (one failed email doesn't block others)
- Idempotency prevents duplicate data

See: [Writing Integrations](../integration/writing-integrations.md)

### Why Self-Hosted?

**Decision:** Must run on user's own hardware.

**Rationale:**
- Privacy: user controls their data
- No SaaS vendor lock-in
- No recurring cloud costs
- Compliance with data sovereignty requirements

**Future Plans:**

Canknowpy will run in 3 different ways, similar to [Mattermost](https://mattermost.com/), [N8N](https://n8n.io/), or [GitLab](https://gitlab.com).

1. Local homelab deployment (for individuals)
    - We like homelabs and we want to get this community to like us
    - Homelabs give users a way try the software before buying with minimal work from us
    - Not all features will be available to the self hosted option and not all can be
2. Business (for companies)
    - Most companies don't want to self host and this makes sense
    - Self hosting for a company is usually more expensive than buying a subscription
    - This also allows more advanced features like Soc2 compliance and other important features companies will use
    - This is managed in our servers and all companies will be in a pool
    - This is similar to how most hosted solutions work
3. Enterprise (for large companies)
    - When a company outgrows the Business plan the will move to the Enterprise plan
    - This comes with dedicated hardware and more support from our team

## Data Privacy & Security

### Authentication Security

- Argon2 password hashing (not bcrypt)
- HttpOnly cookies (JavaScript cannot access)
- `SameSite=Lax` cookies
- The cookie `Secure` flag is off in every environment, because the reverse proxy (Traefik) forwards requests to the backend as HTTP; serve the app over HTTPS at the proxy

### Integration Security

- Integration credentials (OAuth tokens, passwords, API keys) are stored in Postgres as JSON in `user_integration.credentials` and are not encrypted by the application, so protect database access and backups accordingly
- Integration plugins cannot access other users' data
- Each user's integrations isolated by user ID

### Search Security

- Search queries scoped to authenticated user
- No cross-user data leakage
- Search queries are saved to search history (`/search-query`)
- Search endpoints are `GET` requests, so the query text appears in the request URL

## Development Workflow

### Local Development Setup

See [Local Deployment Setup](local-deployment) for the full step-by-step guide.

**Key Environment Variables:**
- `POSTGRES_URL` / `POSTGRES_PORT` / `POSTGRES_USERNAME` / `POSTGRES_PASSWORD` / `POSTGRES_DB` - PostgreSQL connection
- `OPENSEARCH_HOST` / `OPENSEARCH_PORT` (plus optional `OPENSEARCH_USERNAME` / `OPENSEARCH_PASSWORD` / `OPENSEARCH_INDEX`) - OpenSearch connection
- `HATCHET_CLIENT_TOKEN` / `HATCHET_CLIENT_HOST_PORT` / `HATCHET_CLIENT_TLS_STRATEGY` / `HATCHET_CLIENT_API_URL` - Hatchet connection
- `SESSION_SECRET` - Random secret for session encryption
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` - not used by any integration. Each OAuth integration's client comes from its in-app configuration; the health check only reports a hash of the ID
- (See `backend/.env.example` for the rest)

### Homelab Deployment

To run Canknowpy on your own server, see [Install With Docker](/homelab/installation/docker).

## Observability

### Logging

All logs are structured JSON with consistent fields:
- `timestamp` - ISO 8601
- `level` - debug, info, warn, error
- `message` - Human-readable description
- `module` - Which module emitted the log
- `method` - Which method emitted the log
- `requestId` - Request correlation ID
- `userId` - User ID (if authenticated)
- `traceId` - Distributed tracing ID
- `spanId` - Current span ID

See: [Logging Standards](../observability/log.md)

### Tracing

OpenTelemetry distributed tracing for:
- HTTP requests (automatic)
- Database queries (automatic)
- Business operations (manual instrumentation)

Traces are exported to Tempo (OTLP), with Grafana for visualization.

See: [Tracing Standards](../observability/trace.md)

### Metrics

Automatic metrics collection:
- HTTP request rate, duration, errors
- Active sessions count
- Integration sync success/failure rate
- Search query performance

See: [Metrics Standards](../observability/metric.md)

## Testing Strategy

See [Testing](../testing/README.md) for which kind of test to write for which code.

- Unit tests cover integration plugins, the polling engine, and entities
- E2E tests are HTTP-level tests against a real running app instance (supertest), not browser automation, and need Postgres and OpenSearch
- Frontend tests are Playwright tests against the full stack

**Run tests (from `backend/`):**
```bash
# Unit tests
pnpm run test

# E2E tests
pnpm run test:e2e

# Coverage
pnpm run test:cov
```

## Performance Considerations

### Database Performance

- **JSONB:** Content stored as JSONB for flexibility
- **Connection pooling:** TypeORM manages connection pool

### Search Performance

- OpenSearch is a dedicated search engine with explicit index mappings (not dynamic-mapped)
- This moved up from the originally-planned V2 timing into the current default, see the [Roadmap](../roadmap/README.md) for why
- Vector search is optional on top of text search, not a hard requirement
- Large vector indexes need enough OpenSearch heap; the homelab compose defaults to 1 GB (`OPENSEARCH_JAVA_OPTS`)

### Background Tasks

- **Priority queue:** New data fetched before backfill
- **Throttling:** Rate limiting to avoid API quota exhaustion
- **Batching:** Group operations where possible
- **Idempotency:** Skip already-downloaded content

## Scalability

### Current Scale (V1)

Designed for:
- Single user or small family (< 10 users)
- A single home server
- < 100k documents per user
- < 10 concurrent searches

### Future Scale (V3+)

Can scale to:
- Small teams (< 100 users)
- Cloud VPS or bare metal server
- Millions of documents
- Horizontal scaling with multiple backend instances

**Scaling Strategy:**
- OpenSearch is already in place for search
- The backend can already run API and integration workers as separate containers (`PURPOSE=api` / `PURPOSE=integration`)
- Add multiple backend instances behind load balancer
- Keep PostgreSQL as single source of truth

## Common Patterns

### NestJS Patterns

**Controllers:** Thin orchestrators
- Validate input (DTOs)
- Call service methods
- Handle errors (convert to HTTP exceptions)
- Return DTOs

**Services:** Business logic
- No HTTP knowledge (throw domain errors, not HTTP exceptions)
- Return domain objects (not entities)
- Validate business rules

**Entities:** Database schema
- Map to PostgreSQL tables
- Use TypeORM decorators
- Include soft delete support

See: [Controller Standards](../backend/controller.md), [Service Standards](../backend/service.md), [Entity Standards](../backend/data-storage/entity.md)

### Integration Patterns

**Task Types:**
- `start` - Entry point (cron triggers this)
- `list` - Fetch IDs/metadata (e.g., list emails)
- `download` - Fetch full content (e.g., download email)

**Task Spawning:**
- List tasks spawn download tasks (one per item)
- Pagination handled by spawning new list tasks
- Priority degrades with each generation

**Idempotency:**
- Check if content exists before downloading
- Use external ID as deduplication key
- Skip already-downloaded items

See: [Writing Integrations](../integration/writing-integrations.md)

## Where to Go Next

Now that you understand the high-level architecture, dive deeper into specific areas:

**Backend Development:**
- [Service Standards](../backend/service.md)
- [Controller Standards](../backend/controller.md)
- [DTO Standards](../backend/dto.md)
- [Entity Standards](../backend/data-storage/entity.md)

**Integration Development:**
- [Writing Integrations](../integration/writing-integrations.md)
- [OAuth Integration](../integration/oauth.md)
- [Idempotency](../integration/idempotency.md)

**Authentication & Security:**
- [Authorization](../backend/authorization.md)

**Observability:**
- [Logging](../observability/log.md)
- [Tracing](../observability/trace.md)
- [Metrics](../observability/metric.md)

**Coding Standards:**
- [Coding Style](../style/README.md)

**Project Planning:**
- [Roadmap](../roadmap/)

## Getting Help

**Documentation:** You're reading it! Check the sidebar for specific topics.

**Code Examples:** Look at existing modules (e.g., `backend/src/integration/gmail/`) for working examples.
