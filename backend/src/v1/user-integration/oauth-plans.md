# OAuth Implementation Plan

## Overview
Implement unified OAuth endpoints for all integrations following the pattern: `/v1/user-integration/oauth/:integration/{authorize,callback}`

## Endpoints

### 1. GET /oauth/:integration/authorize
**Purpose:** Start OAuth flow, redirect user to provider

**Steps:**
1. Load integration class via IntegrationLoaderService
2. Generate random state token (UUID), store in session with 5min TTL
3. Build redirectUri: `${OAUTH_REDIRECT_BASE_URL}/v1/user-integration/oauth/${integration}/callback`
4. Call `Integration.generateAuthorizationUrl(redirectUri, state)`
5. Redirect (302) to returned OAuth URL

**Session Storage:**
```typescript
req.session.oauth = {
  state: 'uuid-here',
  integration: 'gmail',
  userId: req.session.userId,
  expiresAt: Date.now() + 300000 // 5 minutes
}
```

### 2. GET /oauth/:integration/callback
**Purpose:** Handle OAuth callback, exchange code for tokens

**Steps:**
1. Validate state matches session (`req.session.oauth.state === query.state`)
2. Check for error parameter (`?error=access_denied`)
3. Load integration class
4. Call `Integration.exchangeCodeForTokens(code, redirectUri)`
5. Call `Integration.validateTokens(rawTokens)` � returns structured credentials
6. Save to user_integration table:
   - userId from session
   - integrationId from manifest
   - integrationDomain
   - credentials (encrypted)
   - status: 'ACTIVE'
7. Clear OAuth session data
8. Redirect to frontend success page: `${FRONTEND_URL}/integration/${integration}/success`

**Error Handling:**
- Invalid state � redirect to `${FRONTEND_URL}/integration/error?reason=invalid_state`
- User denied � redirect to `${FRONTEND_URL}/integration/error?reason=access_denied`
- Token exchange failed � redirect to `${FRONTEND_URL}/integration/error?reason=auth_failed`

## Environment Variables
```bash
OAUTH_REDIRECT_BASE_URL=https://api.yewsearch.com
FRONTEND_URL=https://app.yewsearch.com
```

## Integration Contract
Integrations must implement these static methods:
```typescript
static generateAuthorizationUrl(redirectUri: string, state: string): string
static async exchangeCodeForTokens(code: string, redirectUri: string): Promise<Record<string, any>>
static validateTokens(tokens: Record<string, any>): CredentialsType
```

## Implementation Files
- `user-integration/oauth.controller.ts` - New controller with 2 endpoints
- `user-integration/oauth.service.ts` - OAuth business logic
- Add to `user-integration.module.ts` imports

---

## Implementation Steps

### Step 1: Add Environment Variables
**File:** `.env` and backend configuration
- Add `OAUTH_REDIRECT_BASE_URL` (e.g., `https://api.yewsearch.com`)
- Add `FRONTEND_URL` (e.g., `https://app.yewsearch.com`)
- Validate these are loaded at app startup

### Step 2: Create OAuth Service
**File:** `src/v1/user-integration/oauth.service.ts`
- Inject IntegrationLoaderService and UserIntegrationService
- Method: `generateAuthorizationUrl(integration, userId, session)` - generates state, stores in session, returns OAuth URL
- Method: `handleCallback(integration, code, state, session)` - validates state, exchanges code, saves credentials
- Error handling for each failure case

### Step 3: Create OAuth Controller
**File:** `src/v1/user-integration/oauth.controller.ts`
- GET `/oauth/:integration/authorize` - calls service, redirects to OAuth provider
- GET `/oauth/:integration/callback` - calls service, redirects to frontend with success/error
- Both endpoints need session access via `@Req()` decorator

### Step 4: Update User Integration Module
**File:** `src/v1/user-integration/user-integration.module.ts`
- Import OAuthController
- Import OAuthService and add to providers
- Ensure dependencies (IntegrationLoaderService) are available

### Step 5: Add OAuth Methods to Gmail Integration
**File:** `src/integration/gmail/src/main.ts`
- Implement `static generateAuthorizationUrl(redirectUri, state)`
- Implement `static async exchangeCodeForTokens(code, redirectUri)`
- Implement `static validateTokens(tokens)` - returns GmailAuthCredentials
- Load client ID/secret from environment variables

### Step 6: Test Gmail OAuth Flow
**Note:** For manual testing without frontend/login, temporarily hardcode userId in the authorize endpoint:
```typescript
const userId = 'some-uuid-of-existing-user'; // Replace with actual user UUID from DB
req.session.userId = userId;
```

**Testing Steps:**
- Create test user via `POST /v1/user` (get UUID from response)
- Start backend with proper env vars
- Hit authorize endpoint in browser
- Complete Google OAuth consent
- Verify callback saves credentials to database
- Check credentials are encrypted
- Verify integration status is ACTIVE

### Step 7: Add Frontend Success/Error Pages (Later)
- Create `/integration/:domain/success` page
- Create `/integration/error` page with query param handling
- Display appropriate messages to user
