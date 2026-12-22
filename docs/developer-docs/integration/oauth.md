# Integration OAuth Standards

Yew Search supports OAuth 2.0 integrations through one shared pair of endpoints. The user signs in with the provider (Google, for example), and Yew Search stores the tokens it gets back. Gmail, Google Calendar, Google Drive, Dropbox, Outlook, Microsoft Teams and Salesforce use it today.

## Overview

OAuth integrations use a two-step flow:

1. **Authorization** - The user clicks the integration's connect button. The backend builds the provider's authorization URL and redirects to it.
2. **Callback** - The provider redirects back with an authorization code. The backend exchanges it for tokens, stores them, and redirects to the frontend.

The core system owns the endpoints, the session state and the storage. Each integration supplies three static methods for its provider-specific details.

## Who Owns the OAuth Client

Each user supplies their own OAuth client (client id and client secret). There is no environment variable fallback: the user or company owns the OAuth app (Google, Dropbox, Microsoft or Salesforce) and its terms.

- The integration's `manifest.json` declares the client fields in `configFlow` (Gmail, for example, asks for `clientId` and `clientSecret`).
- The frontend shows **Configure Integration** for that integration until the user has saved them. The values are stored per user, per integration domain, in the `integration_config` table through `/v1/integration-config` (`POST`, `GET`, `GET /:id`, `PATCH /:id`, `DELETE /:id`).
- The backend reads them with `IntegrationConfigService.getCredentialsForInjection(userId, domain)` and passes them to the static OAuth methods as `integrationConfig`, and to the running integration as `credentials.__integrationConfig`.

The user-facing setup steps are on each integration's page in the homelab docs.

## Endpoints

### Authorization

```
GET /v1/user-integration/oauth/:integration/authorize
```

**Parameters:**
- `:integration` - Integration domain (such as `gmail` or `google-drive`)

**Query Parameters:**
- `name` - (optional) The name the user typed in the Add dialog. It's kept in the OAuth session and applied when the user integration is created.

The user comes from the session cookie, not a query parameter.

**Response:**
- 302 redirect to the provider's authorization page
- On failure (for example, no OAuth client configured), 302 to `${FRONTEND_URL}/#/integration?error=true&reason=authorization_failed&message=...`

### Callback

```
GET /v1/user-integration/oauth/:integration/callback
```

**Parameters:**
- `:integration` - Integration domain (must match the authorization request)

**Query Parameters:**
- `code` - Authorization code from the provider
- `state` - CSRF token generated during authorization
- `error` - (optional) Set by the provider if the user denied access or authorization failed

**Response:**
- 302 redirect to the frontend (see Error Handling for each case)
- On success, 302 to `${FRONTEND_URL}/?success=true&message=...#/user-integration/:id`

### Reauthorization

```
GET /v1/user-integration/:id/reauth-url
```

Returns `{ url }`, an authorization URL for an existing user integration. It runs the same authorization step and also records the user integration's id in the OAuth session, so the callback updates that row's credentials instead of creating a new one. The frontend uses it when a user integration's `syncStatus` is `reauth_required`.

## OAuth Flow

```
1. User clicks "Connect to Gmail" (a controlFlow link field)
   |
2. Browser -> GET /v1/user-integration/oauth/gmail/authorize?name=...
   |
3. Backend stores { state, userId, integration, name, expiresAt } in session.oauth
   |
4. Backend loads the user's integration_config for gmail
   |
5. Backend calls GmailIntegration.generateAuthorizationUrl(redirectUri, state, integrationConfig)
   |
6. Backend -> 302 redirect to Google
   |
7. User grants access
   |
8. Google -> 302 redirect to /v1/user-integration/oauth/gmail/callback?code=...&state=...
   |
9. Backend checks session.oauth: present, state matches, not expired, same integration
   |
10. Backend calls exchangeCodeForTokens(code, redirectUri, integrationConfig),
    then validateTokens(tokens)
   |
11. Backend creates the user_integration row (or updates it, for reauthorization)
   |
12. Backend clears session.oauth -> 302 redirect to the new user integration's page
```

`redirectUri` is always `${OAUTH_REDIRECT_BASE_URL}/v1/user-integration/oauth/${integrationDomain}/callback`.

## Shared Code

New OAuth integrations use `backend/src/integration/_base/oauth.ts` instead of writing this themselves. Describe the service in an `OAuthProvider` (its URLs and scopes) and:

- The three static methods below are one line each: `authorizationUrl()`, `exchangeCode()` and `tokenCredentials()`.
- `OAuthClient` makes the API calls. It adds the access token, refreshes it after a 401, and throws an `ApiError` the poller knows how to retry or turn into `reauth_required`.

`google-drive/src/main.ts` is the example. Gmail and Google Calendar came first and have their own copies.

## Integration Requirements

An OAuth integration sets `"authType": "oauth"` in `manifest.json` and implements three static methods. The backend calls them on the class without creating an instance.

### generateAuthorizationUrl()

Builds the provider's authorization URL with the scopes the integration needs.

```typescript
static generateAuthorizationUrl(
  redirectUri: string,
  state: string,
  integrationConfig?: Record<string, any>,
): string
```

- `redirectUri` - The callback URL
- `state` - CSRF token generated by the backend
- `integrationConfig` - The user's `configFlow` values (`clientId`, `clientSecret`)

Throw if the client id or secret is missing. Gmail throws "Gmail is not configured: set your Google OAuth clientId and clientSecret in the integration configuration before connecting."

### exchangeCodeForTokens()

Exchanges the authorization code for tokens at the provider's token endpoint.

```typescript
static async exchangeCodeForTokens(
  code: string,
  redirectUri: string,
  integrationConfig?: Record<string, any>,
): Promise<Record<string, any>>
```

Returns the raw token response (`access_token`, `refresh_token`, `expires_in`, and so on).

### validateTokens()

Checks the token response and turns it into the credentials object to store.

```typescript
static validateTokens(tokens: Record<string, any>): GmailAuthCredentials
```

Throw if a required field is missing. Store only per-user tokens here, never the client id or secret, which stay in `integration_config`. Gmail stores:

```typescript
return new GmailAuthCredentials({
  accessToken: tokens.access_token,
  refreshToken: tokens.refresh_token,
});
```

Gmail requires a `refresh_token`, so its authorization URL sets `access_type: 'offline'` and `prompt: 'consent'`.

### Manifest

The connect button is a `link` field in `controlFlow`, and the client fields are in `configFlow` (from `gmail/manifest.json`):

```json
"authType": "oauth",
"controlFlow": [
  {
    "type": "link",
    "name": "oauth_link",
    "label": "Authorize Gmail Access",
    "url": "{{BACKEND_URL}}/v1/user-integration/oauth/gmail/authorize",
    "buttonText": "Connect to Gmail",
    "helpText": "Click the button above to authorize access to your Gmail account",
    "openInNewTab": true
  }
],
"configFlow": [
  { "type": "text", "name": "clientId", "label": "Google OAuth Client ID", "required": true },
  { "type": "password", "name": "clientSecret", "label": "Google OAuth Client Secret", "required": true }
]
```

The frontend renders both from the manifest, so an OAuth integration needs no frontend code.

### Scopes

| Integration | Scopes |
|---|---|
| Gmail | `gmail.readonly`, `gmail.labels` |
| Google Calendar | `calendar.events.readonly` |
| Google Drive | `drive.readonly` |
| Dropbox | `account_info.read`, `files.metadata.read`, `files.content.read` |
| Outlook | `offline_access`, `User.Read`, `Mail.Read` |
| Salesforce | `api`, `refresh_token` |
| Microsoft Teams | `offline_access`, `User.Read`, `Team.ReadBasic.All`, `Channel.ReadBasic.All`, `ChannelMessage.Read.All`, `Chat.Read` |

## Environment Configuration

```bash
# Base URL for OAuth callbacks. Must be the address the provider can redirect
# the browser to (8443 is the backend's default port in local dev).
OAUTH_REDIRECT_BASE_URL=http://localhost:8443

# The frontend's address. The backend redirects the browser here after
# authorization and callback.
FRONTEND_URL=http://localhost:3000
```

In production, `OAUTH_REDIRECT_BASE_URL` must use HTTPS. Providers reject non-HTTPS redirect URIs except for `localhost`.

## Security Considerations

### State Parameter (CSRF Protection)

1. The backend generates a random state (a UUIDv7) during authorization.
2. It stores the state in `session.oauth` with a 5 minute expiry.
3. The state goes into the provider's authorization URL, and the provider returns it on the callback.
4. The callback rejects the request if there's no OAuth session, the state doesn't match, the session expired, or the integration domain differs.

### Token Storage

OAuth tokens are stored as JSON in the `user_integration.credentials` column in Postgres. The client id and secret are stored as JSON in `integration_config.credentials`. Neither has application-level encryption, so anyone with database access can read them. `integration_config` credentials are redacted from API responses.

### Token Refresh

When a Google API call returns 401, Gmail and Google Calendar call `refreshCredentials()`. It uses `CredentialService`, which takes a lock per user integration (the `oauth_refresh_lock` table, 30 second expiry) so only one task refreshes at a time, then saves the new tokens. If the refresh fails with `invalid_grant` or "Token has been expired or revoked", the task fails and the user integration's `syncStatus` becomes `reauth_required`.

## Error Handling

| Case | Redirect |
|---|---|
| User cancels at the provider | `${FRONTEND_URL}/#/integration?error=true&reason=access_denied` |
| Other provider error | `${FRONTEND_URL}/#/integration?error=true&reason=oauth_error` |
| `code` or `state` missing | `${FRONTEND_URL}/#/integration?error=true&reason=missing_parameters` |
| Authorization step throws (for example, no OAuth client configured) | `${FRONTEND_URL}/#/integration?error=true&reason=authorization_failed&message=<error message>` |
| No OAuth session, or session expired | `${FRONTEND_URL}/?error=true&message=OAuth session expired. Please try again.#/integration` |
| State mismatch | `...message=Invalid OAuth state. Please try again.#/integration` |
| Integration domain mismatch | `...message=Integration mismatch. Please try again.#/integration` |
| Integration not loaded | `...message=Integration not found. Please contact support.#/integration` |
| Integration has no OAuth methods | `...message=This integration does not support OAuth.#/integration` |
| Reauthorizing someone else's integration | `...message=Unauthorized: You do not own this integration.#/integration` |
| Token exchange or validation throws | `...message=Authorization failed. Please try again.#/integration` |

## OAuth vs Non-OAuth Integrations

**OAuth (`authType: "oauth"`):**
- Gmail
- Google Calendar
- Google Drive
- Dropbox
- Outlook
- Microsoft Teams
- Salesforce

**Credentials (`authType: "credentials"`):** every other integration. The user types a server address, token or password into the form, for example FTP's host, username and password or Jellyfin's server URL and API key.

A non-OAuth integration leaves out the three static methods. Its `controlFlow` fields are saved as the user integration's credentials when the user submits the Add form.

## Testing OAuth Integrations

1. Create an OAuth client with the provider (for Google, an OAuth 2.0 client in Google Cloud).
2. Add the redirect URI `http://localhost:8443/v1/user-integration/oauth/{integration}/callback`.
3. Set `OAUTH_REDIRECT_BASE_URL` and `FRONTEND_URL` for the backend.
4. In Yew Search, open the integration under Browse Integrations, click **Configure Integration**, and save the client id and secret.
5. Click the connect button and complete the flow in the browser.
6. Check the new `user_integration` row's `credentials`.
7. Test the error cases: cancel at the provider, and connect with no client configured.

## Next Steps

After implementing OAuth support in your integration:

1. Set `"authType": "oauth"` in `manifest.json` and add the `link` field to `controlFlow` and the client fields to `configFlow`.
2. Implement `refreshCredentials()` handling for 401 responses, following Gmail.
3. Test the full flow, including reauthorization from a `reauth_required` integration.
4. Add the provider's setup steps to the homelab docs.
