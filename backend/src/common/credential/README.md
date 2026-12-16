# Credential Service

## Problem We're Solving

When OAuth access tokens expire, integrations need to use the refresh token to get a new access token. However, when multiple tasks are running concurrently for the same user-integration, they all detect the expired token at nearly the same time and ALL attempt to refresh simultaneously.

This creates several critical problems:

1. **Race Condition**: 100 concurrent tasks = 100 refresh requests to Google
2. **Database Thrashing**: Each task writes its refreshed credentials to the database, overwriting each other
3. **Token Invalidation**: Some OAuth providers (like Google) rotate the refresh token during refresh. If Task 1 gets refresh_token_A and Task 2 gets refresh_token_B, when Task 2 overwrites the database with refresh_token_B, Task 1's refresh_token_A becomes invalid
4. **Cascading Failures**: Tasks using the old/invalid tokens fail with 401 errors, triggering MORE refresh attempts
5. **API Rate Limiting**: Excessive refresh requests may trigger rate limits from OAuth providers

## Solution: Distributed Lock in Postgres

We use a lock table in Postgres (`oauth_refresh_lock`) as a distributed lock that ensures **only one task** refreshes credentials for a given user-integration at a time. All other tasks wait for the refresh to complete, then reload the fresh credentials from the database.

### How It Works

1. Task A detects expired credentials (401 error)
2. Task A requests credential refresh from `CredentialService`
3. `CredentialService` attempts to acquire the lock row for that user-integration
4. **If lock acquired**:
   - Perform OAuth refresh with provider
   - Update credentials in database
   - Release lock
   - Return new credentials
5. **If lock NOT acquired** (another task is refreshing):
   - Wait for lock to be released
   - Reload credentials from database

This ensures exactly **one refresh request per expiration**, regardless of concurrency level.

## How Integrations Use It

Integrations should detect 401 errors and request credential refresh through the service:

```typescript
export class GmailIntegration extends BaseIntegration {
  private credentialService: CredentialService;
  private userIntegrationId: string;

  public async runTask(task: GmailTask): Promise<GmailTaskResult> {
    try {
      // Attempt API call
      const response = await this.gmailClient.users.messages.list(query);
      return this.buildResult(response);
    } catch (error) {
      // If token expired, refresh using the credential service
      if (error.code === 401) {
        const newCredentials = await this.credentialService.getOAuthCredentials(
          this.userIntegrationId,
          async (currentCreds) => {
            // This callback only executes if we acquired the lock
            // Perform actual OAuth refresh with provider
            const oauth2Client = new google.auth.OAuth2(
              currentCreds.clientId,
              currentCreds.clientSecret
            );
            oauth2Client.setCredentials({
              refresh_token: currentCreds.refreshToken,
            });

            const { credentials } = await oauth2Client.refreshAccessToken();

            return {
              ...currentCreds,
              accessToken: credentials.access_token,
              refreshToken: credentials.refresh_token || currentCreds.refreshToken,
            };
          }
        );

        // Update local OAuth client with fresh credentials
        this.oAuth2Client.setCredentials({
          access_token: newCredentials.accessToken,
          refresh_token: newCredentials.refreshToken,
        });

        // Retry the task with fresh credentials
        return await this.runTask(task);
      }

      throw error;
    }
  }
}
```

## Integration Workers in Another Process

When the integration task worker runs in its own process (`PURPOSE=integration`), it has no database connection, so it can't call `getOAuthCredentials` directly. Instead, `src/integration/_polling/backend-client.ts` gives integrations a drop-in `credentialService` with the same `getOAuthCredentials(userIntegrationId, refreshCallback)` contract. It drives the same lock over the internal worker API (`src/v1/internal-worker/internal-worker.controller.ts`), with the refresh callback running in the worker:

| Worker call | `CredentialService` method | What it does |
|---|---|---|
| `POST oauth/acquire` | `tryAcquireRefreshLock` | Takes the lock; returns the lock value and current credentials, or nothing if another task holds it |
| `POST oauth/complete` | `completeRefresh` | Saves the refreshed credentials and releases the lock, only if the caller still owns it |
| `POST oauth/release` | `releaseRefreshLock` | Releases the lock without saving, when the refresh failed |
| `POST oauth/status` | `isRefreshLocked`, `readCredentials` | Lets a waiting worker poll until the lock is free, then read the fresh credentials |

It's the same lock, the same 30-second expiry and the same owner-checked release as `getOAuthCredentials`.

## Benefits

- **Prevents race conditions**: Only one refresh happens at a time per user-integration
- **Reduces API calls**: 100 concurrent tasks = 1 refresh request instead of 100
- **Database consistency**: Only one write per refresh cycle
- **Works across servers**: The lock works in distributed/clustered environments
- **Self-healing**: Lock TTL prevents deadlocks if a process crashes during refresh
- **Provider-friendly**: Avoids rate limiting from excessive refresh requests

## Architecture

```
Multiple Tasks (100+ concurrent)
    ↓
CredentialService (distributed lock coordination)
    ↓
OAuth Provider (Google) - ONE refresh request
    ↓
Database - ONE update
    ↓
All tasks get fresh credentials
```
