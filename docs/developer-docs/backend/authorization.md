# Authorization Standards

Canknowpy authenticates requests in four ways: cookie-based sessions for the web app, API keys sent as a bearer token, OAuth 2.1 access tokens for MCP clients, and a shared worker token for the internal worker API. This document explains each one, the rationale behind choosing server-side sessions over JWT, and how they are implemented in the codebase today. None of these credentials is a JWT.

## Why Cookies Over JWT?

The web app uses cookie-based sessions and **never uses JWT tokens**. This is a deliberate architectural decision driven by privacy and security requirements. The same reasoning applies to API keys and OAuth tokens: each one is looked up server-side on every request, so deleting it takes effect immediately.

### The Remote Logout Problem

The fundamental issue with JWT tokens is that they cannot be invalidated remotely:

**JWT Tokens:**
- Self-contained and stateless
- Validated using cryptographic signature alone
- Not stored in any central database or session store
- Valid until they expire (typically hours or days)
- **Cannot be revoked or invalidated before expiration**

**Cookie-Based Sessions:**
- Session ID stored in cookie, session data stored server-side (Postgres)
- Validated against the session store on every request
- Can be deleted from the session store at any time
- **Immediately invalidated when removed from session store**

### Why Remote Logout Matters

For a privacy-focused search engine handling sensitive personal data, remote logout is critical: if we detect suspicious activity or a user reports their account compromised, we can terminate sessions instantly, without waiting for a token to expire.

## Sessions

Canknowpy has **no dedicated authentication controller or `/v1/auth/*` namespace**. Login, logout, and session management are CRUD operations on the `UserSession` resource.

### Two Tables: One for the Live Session, One for the Audit Trail

- **`session`** (`SessionEntity`, via `express-session` and the store in `src/common/session/`) is the actual authentication store. The session cookie (`connect.sid` by default) carries a session ID that `express-session` looks up there on every request. Every session-authenticated request goes through this path. Expired rows are ignored when read, and `ExpiredRowCleanupService` deletes them.
- **`user_session`** (`UserSessionEntity`) is a separate, parallel record of sessions. It backs the session-management UI (showing a user every active session, letting them terminate one). It is not consulted on every request; only the session-management endpoints read and write it directly.

### `UserSessionEntity` (`src/v1/user-session/entities/user-session.entity.ts`)

```typescript
@Entity('user_session')
@Index(['userId'])
@Index(['sessionId'], { unique: true })
export class UserSessionEntity {
  id: string;           // UUID primary key
  sessionId: string;    // the express-session id - unique
  userId: string;       // uuid, the owning user
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

There is no `lastAccessedAt` or `metadata` field. This row isn't touched on every request, only on login (and re-login, see below).

### Login: `POST /v1/user-session`

`UserSessionController.createOne()` (`src/v1/user-session/user-session.controller.ts`):

1. Looks up the user by email, verifies the password with Argon2 (`UserEntity.verifyPassword`).
2. `UserSessionService.createOne()` either inserts a new `user_session` row keyed by the current `req.session.id`, or, if a row for that `sessionId` already exists (the same browser session logging in again), updates it in place instead of inserting a duplicate, since `sessionId` is a unique column.
3. Sets `req.session.userId` on the express-session session. This is the actual authentication state.

### Signing Up and Joining

There's one way to sign up and one way to join (Trello BKWs6MvD):

- **Sign up:** `POST /v1/user/sign-up` creates an account and an organization it owns, in one transaction, and logs it in. It's open on first run (no account exists yet), and that organization becomes the install's default. After that it needs `ALLOW_SIGNUP=true` on the backend, otherwise it's a 403 with code `SIGN_UP_CLOSED`. `GET /v1/user/sign-up-status` returns `{ firstRun, canSignUp }` for the login and sign-up pages.
- **Join:** only by accepting an invitation. `POST /v1/invitation/:id/sign-up` creates an account for the invited email, with its own organization (named `Personal` unless given), and logs it in, without joining. `POST /v1/invitation/:id/accept` joins, and needs a login whose email is the invited one (403 `INVITATION_EMAIL_MISMATCH` otherwise). `POST /v1/invitation/:id/decline` uses the link up. Links last 7 days (410 `INVITATION_EXPIRED`) and work once. Canknowpy sends no email yet, so holding the link is the proof.

Every account owns at least one organization, so nobody is ever in none. Transferring the last one you own is refused (409 `LAST_OWNED_ORGANIZATION`).

There's no route to create an account for someone else, add an existing account to an organization directly, or delete someone else's account. The `user:create` CLI command is the server admin's way back in: the account joins the default organization and gets its own organization too.

### Logout: `DELETE /v1/user-session/me`

Deletes the current `user_session` Postgres row and destroys the stored session (`req.session.destroy()`), which is what logs the user out.

### Session Management Endpoints

All on `UserSessionController`, all guarded by `AuthorizationGuard`:

- `GET /v1/user-session` - list the current user's sessions (reads the Postgres table, for display)
- `GET /v1/user-session/me` - the current session
- `GET /v1/user-session/:id` - a specific session, scoped to the caller
- `DELETE /v1/user-session/:id` - terminate one of the caller's other sessions

`DELETE /v1/user-session/:id` is a real remote logout. `UserSessionService.deleteOne()` deletes the `session` row and then the `user_session` row, so the other browser is logged out on its next request.

There is no "logout all devices" or admin force-logout endpoint today.

### Cookie Configuration

The `express-session` cookie config (`src/main.ts`):

```typescript
cookie: {
  httpOnly: true,
  secure: false,       // Traefik terminates TLS and forwards plain HTTP, so this must stay false
  sameSite: 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  domain: sessionCookieDomain(NODE_ENV, SESSION_DOMAIN),
}
```

`sessionCookieDomain` (`src/common/config/deployment.ts`) gives `SESSION_DOMAIN` only in production, and only when it's set. With no domain the cookie belongs to the backend's own host, which works on any domain, IP or `localhost`. The hosted service sets `SESSION_DOMAIN=canknowpy.com` to share the cookie across its subdomains. There's no `canknowpy.com` fallback, so a self-hosted install can run with `NODE_ENV=production`.

Note this is **not** `secure: true` / `sameSite: 'strict'`. `secure: true` would break cookies entirely behind Traefik's HTTP-to-the-backend forwarding, and `sameSite: 'lax'` (not `'strict'`) is what is deployed.

## `AuthorizationGuard`

`src/common/auth/authorization.guard.ts` protects every `/v1` route that needs a logged-in user. It accepts an API key or a session:

```typescript
@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly userService: UserService,
    private readonly apiKeyAuthService: ApiKeyAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const authorization: string | undefined = request.headers?.authorization;
    if (authorization?.startsWith('Bearer ')) {
      const rawKey = authorization.slice('Bearer '.length).trim();
      if (!rawKey) {
        return false;
      }

      const userId = await this.apiKeyAuthService.resolveUserId(rawKey);
      if (!userId) {
        return false;
      }

      request.user = await this.userService.readOne({
        user: 'system',
        id: userId,
      });

      return true;
    }

    if (!request.session) {
      return false;
    }

    if (!request.session.userId) {
      return false;
    }

    const user = await this.userService.readOne({
      user: 'system',
      id: request.session.userId,
    });

    request.user = user;

    return true;
  }
}
```

If a bearer token is present, it must be a valid API key. A missing or unknown key is rejected outright, with no fallback to the session, so a bad key never turns into an anonymous or cookie-authenticated request. Without a bearer token, the guard checks the `request.session.userId` set at login. Either way it loads the user and attaches it to `request.user`. It then loads the user's grants once, as a `Caller`, onto `request.caller`: their active organization grants, the baseline every member holds, and `*` where they own the organization. The grant guard checks `@HasGrantAction` against it, and controllers pass it to services with `callerOf(req)` (see [Permission Recipes](./permission-recipes.md)).

### One Organization per Request

Every request runs in one organization (Trello ejNdM3Ei), and every row a user makes belongs to exactly one: integrations, search history, outputs, configs, settings, tutorial status, API keys and MCP consents carry `organization_id`, and content, tasks and team shares get theirs through their integration. The guard narrows the caller to that organization before anything runs, so `caller.grants` only holds grants there and `secure()` only reaches rows there.

- **Where it comes from.** The `organizationId` query parameter, on every route. `OrganizationQueryMiddleware` (`src/common/organization/`) takes it out of `req.query` before validation, checks it's a UUID and puts it on `req.organizationId`, so no DTO declares it. The frontend copies it from its own address onto every call. It is never read from the session.
- **Membership.** Naming an organization you aren't in is a 403 with `organization.not_member`. Naming none is a 400 with `organization.required`, unless you're in exactly one, which is then used. Request bodies and list filters no longer take an `organizationId`: what's created or listed is in the request's organization.
- **Credentials tied to one.** An API key works only in the organization it was made in, and an OAuth token only in the one picked on the consent screen. A request naming another is refused.
- **Routes outside any.** `@AnyOrganization()` (from `src/common/organization/organization-scope.ts`) keeps the caller's grants in all their organizations, for routes about organizations themselves, your session, and server status. `@OptionalOrganization()` (`GET /v1/user/me`) uses the organization if one is named or you have only one, and none otherwise.

`AuthorizationModule` (`src/common/auth/authorization.module.ts`) provides the guard and re-exports `UserModule`. `ApiKeyAuthService` comes from the `@Global` `ApiKeyAuthModule` (`src/v1/api-key/api-key-auth.module.ts`), not from `AuthorizationModule`. The guard is instantiated separately in each module that uses it, so any new dependency of the guard must come from a `@Global` module. Re-exporting a `TypeOrmModule.forFeature` from `AuthorizationModule` does not make the repository available in those modules.

## API Keys

API keys (`src/v1/api-key/`) let scripts and the agent call the API without a session.

- **Create and manage**: `POST /v1/api-key` creates a key, and `GET`, `PATCH` (name only), and `DELETE /v1/api-key/:id` manage the caller's own keys. All routes use `AuthorizationGuard` and the `apiKey` recipe, so they reach the caller's own keys, plus everyone's in an organization where they hold `apiKey.<action>.others`. Making and seeing keys needs the `apiKey` permissions, which are opt-in: not every member has them.
- **The key**: the raw key is a random UUID (`randomUUID()`). It is returned once, in the `key` field of the create response, and can't be read again. Every other response shows only `maskedKey` (`########-####-####-####-<last segment>`).
- **Storage**: only the SHA-256 hex digest is stored, in `api_key.key_hash` (unique, indexed), plus the last segment for display. `hashApiKey()` in `api-key.hash.ts` is shared by creation and authentication so both hash the same way. SHA-256 is used instead of Argon2 because the key is high-entropy and machine-generated, and authentication needs a single indexed lookup, which a salted hash can't support.
- **Authentication**: send `Authorization: Bearer <key>`. `ApiKeyAuthService.resolve()` hashes the presented key and looks up the row by `keyHash`, returning its user and organization.
- **One organization**: a key belongs to the organization it was made in and only works there.
- **No scopes**: a key acts as its owning user, with exactly that user's permissions. There is no per-key permission or scope.
- **Revocation**: `DELETE /v1/api-key/:id` soft-deletes the row (`deletedAt`). Soft-deleted rows are excluded from the lookup, so a revoked key stops working on the next request.

## MCP Authentication: `McpAuthorizationGuard`

The MCP endpoint (`/mcp`, `src/mcp/mcp-http.controller.ts`) uses its own guard, `src/mcp/mcp-authorization.guard.ts`, instead of `AuthorizationGuard`. It accepts three credentials, checked in this order:

1. A bearer token that is a valid OAuth access token (`OauthAccessTokenService.validateOne()`).
2. Otherwise, the same bearer token as an API key (`ApiKeyAuthService.resolve()`), so the agent can call back in with whichever credential started the run.
3. With no bearer token, the session cookie (`request.session.userId`).

Each runs in one organization: an OAuth token in the one its consent was given for, an API key in its own, and the cookie in the `organizationId` query parameter of the MCP URL. The agent adds that parameter when it calls back on a browser's cookie, so its searches stay in the organization the search was made in.

On failure it returns 401 with a `WWW-Authenticate: Bearer resource_metadata="https://api.canknowpy.com/.well-known/oauth-protected-resource"` header (plus `error="invalid_token"` when a bearer token was rejected), which is how an MCP client discovers where to authenticate.

The guard also handles MCP auditing. It prefixes `request.requestId` with `mcp-`, so every log line for the request is marked as MCP traffic, and it logs one line per request with the user, the JSON-RPC method, and for `tools/call`, the tool name and arguments.

## OAuth 2.1 for MCP

`src/v1/oauth-flow/oauth-flow.controller.ts` implements the OAuth 2.1 authorization-code flow that MCP clients use. These routes are not versioned (`@Controller()` with no `version`):

- `GET /.well-known/oauth-protected-resource` - protected resource metadata (`resource` is `https://api.canknowpy.com/mcp`).
- `GET /.well-known/oauth-authorization-server` - authorization server metadata. It advertises `response_types_supported: ['code']`, `grant_types_supported: ['authorization_code', 'refresh_token']`, `code_challenge_methods_supported: ['S256']`, and `token_endpoint_auth_methods_supported: ['none']` (public clients only).
- `POST /register` - dynamic client registration. Requires `redirect_uris`.
- `GET /oauth/authorize` - validates the request and redirects to the frontend consent screen (`#/oauth-approve`), every time: the user picks the organization the app works in there, so an app approved before is still asked.
- `GET /oauth/client-info` - display-only client lookup for the consent screen.
- `POST /oauth/login` - logs in from the consent screen and creates a normal session.
- `POST /oauth/consent` - records consent (session required) for the organization in its `organizationId` (which the user must be in; one consent per user, app and organization, reused when approved again) and returns the redirect URL with the code. Codes and tokens get their organization through the consent.
- `POST /oauth/token` - exchanges a code (`grant_type=authorization_code`, with the PKCE verifier) or a refresh token (`grant_type=refresh_token`) for tokens.

PKCE is required and only `S256` is accepted. Lifetimes:

| Credential | Lifetime | Source |
|---|---|---|
| Authorization code | 90 seconds | `oauth-code.service.ts` (`CODE_TTL_MS`) |
| Access token | 1 hour | `oauth-access-token.constants.ts` (`ACCESS_TOKEN_TTL_MS`) |
| Refresh token | 30 days, rotated on every use | `oauth-refresh-token.constants.ts` (`REFRESH_TOKEN_TTL_MS`) |

Codes and tokens are random 32-byte base64url strings. Codes are rows in `oauth_code`, deleted as they're redeemed. Access and refresh tokens are one row per issued token, which is both what the guard checks (not revoked, not expired) and the record used for management. Users can list and revoke clients, consents, and tokens through the `/v1/oauth-client`, `/v1/oauth-consent`, `/v1/oauth-access-token`, and `/v1/oauth-refresh-token` endpoints.

The issuer and resource URIs are currently fixed to `https://api.canknowpy.com` in `src/v1/oauth-flow/oauth-flow.constants.ts` (`OAUTH_ISSUER`, `MCP_CANONICAL_RESOURCE_URI`, `PROTECTED_RESOURCE_METADATA_URL`). They are not read from configuration, so a self-hosted deployment on another domain advertises the wrong URLs.

OAuth consents have a `scope` column, but there is no scope system. An OAuth token acts as its owning user, like an API key.

## Internal Worker API: `WorkerTokenGuard`

`src/v1/internal-worker/worker-token.guard.ts` protects the internal worker API (`/v1/internal/worker/*`), which remote integration workers use to submit task events and results, check existing content, read integration config, report sync status, and coordinate OAuth refreshes. A request must send the shared `WORKER_API_TOKEN` in the `x-yew-worker-token` header. The comparison uses `timingSafeEqual`. If `WORKER_API_TOKEN` is not set, every request is refused with 403, so the API can't be left open by accident. This guard identifies a worker, not a user, and does not set `request.user`.

## Password Storage

Passwords are hashed using Argon2 (`UserEntity.hashPassword` on insert and update, `UserEntity.verifyPassword` on login), never bcrypt, MD5/SHA, or plain text.

## What Doesn't Exist Yet

There is no rate limiting (`@Throttle`) on the login endpoint, no CSRF token mechanism beyond the `sameSite` cookie attribute, no session-fixation regeneration on login, no MFA, and no scopes or permissions on API keys or OAuth tokens. These are not built yet. If you add any of them, update this file.

## Trade-Offs and Limitations

**Cookies + the `session` table (the live path):**
- Scales horizontally (stateless application servers, shared Postgres)
- One primary key lookup per request, and one write to move the session's expiry
- Sessions and OAuth tokens are covered by the Postgres backup

**The `user_session` table (the audit/management path):**
- Lets users see and manage their own active sessions
- Not consulted on the hot authentication path, so its latency matters less

**API keys (Postgres lookup):**
- One indexed query per API-key request, with no cache

### JWT Advantages We're Giving Up

JWT needs no session store and no per-request lookup, and verifies independently across services. None of that matters here, since Canknowpy is a monolith and remote logout matters more than a small performance gain.

## Summary

Canknowpy uses server-side credentials instead of JWT because:

1. **Remote logout is critical** - sessions, API keys, and OAuth tokens can be terminated immediately when needed
2. **Privacy and security first** - users trust us with sensitive data
3. **JWT's benefits don't apply** - we're a monolith, not microservices

The implementation is a `UserSession` CRUD resource, an `ApiKey` resource, the OAuth modules for MCP, and three guards: `AuthorizationGuard` (session or API key), `McpAuthorizationGuard` (OAuth token, API key, or session), and `WorkerTokenGuard` (worker token).
