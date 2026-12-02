# User Integration

The user-integration service acts as the join table between users and integrations, storing authentication credentials, configuration, and polling state. Each user-integration represents a configured connection to an external service (Gmail, FTP, Slack, etc.) with its own credentials and settings.

## Design Philosophy

Following patterns from **Home Assistant** and **N8N**, we use:

- **Flexible credentials storage** - JSONB field supports any auth type (OAuth, API keys, passwords)
- **Separation of concerns** - Credentials (auth), config (user settings), meta (system state)
- **Polling-based sync** - Background jobs poll integrations at configurable intervals
- **Integration-defined structure** - Each integration defines its own credential/config schema
- **Soft deletes** - Preserve data integrity when integrations are removed

## Schema

| Field                     | Type      | Indexed | Description                                                                        |
| ------------------------- | --------- | ------- | ---------------------------------------------------------------------------------- |
| **id**                    | UUID      | ✅ PK   | Unique record identifier                                                           |
| **user_id**               | UUID      | ✅ FK   | References the user who owns this integration                                      |
| **integration_domain**    | varchar   | ❌      | Registry key used to look up the integration (e.g., `"gmail"`, `"ftp"`, `"slack"`) |
| **credentials**           | JSONB     | ❌      | Auth details - access tokens, refresh tokens, API keys, passwords                  |
| **config**                | JSONB     | ❌      | User-provided configuration (URLs, channels, intervals, filters)                   |
| **meta**                  | JSONB     | ❌      | Metadata (token expiry, last sync time, system info)                               |
| **status**                | enum      | ❌      | Connection state: `active`, `error`, `revoked`, `pending`                          |
| **last_sync_at**          | timestamp | ❌      | When the last sync completed                                                       |
| **next_sync_at**          | timestamp | ✅      | When the next sync should occur (polled by background jobs)                        |
| **sync_state**            | JSONB     | ❌      | Integration-specific sync state (cursors, tokens, last message IDs)                |
| **sync_status**           | enum      | ❌      | Polling status: `active`, `paused`, `error`                                        |
| **poll_interval_minutes** | int       | ❌      | How often to poll this integration (default: 15 minutes)                           |
| **created_at**            | timestamp | ❌      | When this integration was created                                                  |
| **updated_at**            | timestamp | ❌      | When this integration was last updated                                             |
| **deleted_at**            | timestamp | ❌      | Soft delete timestamp (null for active integrations)                               |

## Example Records

### Gmail Integration (OAuth)

```json
{
  "id": "ui_123",
  "userId": "user_456",
  "integrationDomain": "gmail",
  "credentials": {
    "accessToken": "ya29.a0AfH6SMB...",
    "refreshToken": "1//0gFZ...",
    "expiresAt": "2025-10-10T11:00:00Z"
  },
  "config": {
    "labels": ["INBOX", "IMPORTANT"],
    "excludeSpam": true
  },
  "meta": {
    "email": "user@gmail.com",
    "lastTokenRefresh": "2025-10-10T10:00:00Z"
  },
  "status": "active",
  "lastSyncAt": "2025-10-10T10:15:00Z",
  "nextSyncAt": "2025-10-10T10:30:00Z",
  "syncState": {
    "historyId": "12345",
    "lastMessageId": "18a4b5c6d7e8f9"
  },
  "syncStatus": "active",
  "pollIntervalMinutes": 15,
  "createdAt": "2025-10-10T09:00:00Z",
  "updatedAt": "2025-10-10T10:15:00Z",
  "deletedAt": null
}
```

### FTP Integration (Password Auth)

```json
{
  "id": "ui_789",
  "userId": "user_456",
  "integrationDomain": "ftp",
  "credentials": {
    "username": "ftpuser",
    "password": "encrypted_password_here"
  },
  "config": {
    "host": "ftp.example.com",
    "port": 21,
    "path": "/uploads",
    "filePattern": "*.csv"
  },
  "meta": {
    "lastConnectionTest": "2025-10-10T10:00:00Z"
  },
  "status": "active",
  "lastSyncAt": "2025-10-10T10:00:00Z",
  "nextSyncAt": "2025-10-10T11:00:00Z",
  "syncState": {
    "lastModified": "2025-10-10T09:45:00Z",
    "processedFiles": ["file1.csv", "file2.csv"]
  },
  "syncStatus": "active",
  "pollIntervalMinutes": 60,
  "createdAt": "2025-10-09T15:00:00Z",
  "updatedAt": "2025-10-10T10:00:00Z",
  "deletedAt": null
}
```

### Slack Integration (OAuth)

```json
{
  "id": "ui_234",
  "userId": "user_456",
  "integrationDomain": "slack",
  "credentials": {
    "accessToken": "xoxp-123456789...",
    "botToken": "xoxb-987654321...",
    "teamId": "T123456"
  },
  "config": {
    "channels": ["#engineering", "#general"],
    "includeThreads": true
  },
  "meta": {
    "teamName": "Acme Corp",
    "installedBy": "user@example.com"
  },
  "status": "active",
  "lastSyncAt": "2025-10-10T10:05:00Z",
  "nextSyncAt": "2025-10-10T10:20:00Z",
  "syncState": {
    "channelCursors": {
      "C123456": "1696944000.123456",
      "C789012": "1696944120.789012"
    }
  },
  "syncStatus": "active",
  "pollIntervalMinutes": 15,
  "createdAt": "2025-10-09T12:00:00Z",
  "updatedAt": "2025-10-10T10:05:00Z",
  "deletedAt": null
}
```

## Field Details

### credentials

JSONB field with integration-specific structure. Credentials are **redacted** in JSON responses via `toJSON()` method.

**OAuth integrations:**

```json
{
  "accessToken": "token_here",
  "refreshToken": "refresh_token_here",
  "expiresAt": "2025-10-10T11:00:00Z"
}
```

**Password/API Key integrations:**

```json
{
  "username": "user",
  "password": "encrypted_password",
  "apiKey": "key_here"
}
```

### config

User-provided configuration specific to each integration type.

**Examples:**

- Gmail: `{ "labels": ["INBOX"], "excludeSpam": true }`
- FTP: `{ "host": "ftp.example.com", "path": "/uploads" }`
- Slack: `{ "channels": ["#engineering"] }`

### meta

System-generated metadata about the integration.

**Examples:**

- OAuth token expiry times
- Last connection test results
- User email for the connected account
- Integration-specific identifiers

### syncState

Integration-specific state used for incremental syncing.

**Examples:**

- Gmail: `{ "historyId": "12345", "lastMessageId": "abc" }`
- Slack: `{ "channelCursors": { "C123": "timestamp" } }`
- FTP: `{ "lastModified": "2025-10-10T09:00:00Z" }`

## Status Fields

### status (Connection Status)

Indicates the health of the integration connection:

- **`active`** - Integration is connected and working
- **`error`** - Connection failed or credentials invalid
- **`revoked`** - User revoked access on external service
- **`pending`** - OAuth flow in progress, not yet completed

### syncStatus (Polling Status)

Controls background polling behavior:

- **`active`** - Polling is enabled, integration will be synced
- **`paused`** - User paused polling, no syncs will occur
- **`error`** - Polling encountered repeated errors

## Polling System

### How Polling Works

1. **Background Job:** Runs every minute, queries for integrations where `next_sync_at <= NOW()`
2. **Fetch Integration:** Loads integration class and credentials
3. **Execute Sync:** Calls integration's `poll()` method
4. **Update State:** Updates `last_sync_at`, `next_sync_at`, `sync_state`
5. **Store Content:** Saves retrieved content to `user_integration_content` table

### nextSyncAt Calculation

```typescript
nextSyncAt = lastSyncAt + pollIntervalMinutes * 60 * 1000;
```

Example:

- Last sync: `2025-10-10T10:00:00Z`
- Interval: `15` minutes
- Next sync: `2025-10-10T10:15:00Z`

### Poll Interval Guidelines

| Integration Type | Recommended Interval | Reason                            |
| ---------------- | -------------------- | --------------------------------- |
| Gmail            | 15 minutes           | Balance freshness and API quota   |
| Slack            | 15 minutes           | Real-time not critical for search |
| FTP              | 60 minutes           | Files don't change frequently     |
| API              | 30 minutes           | Depends on data freshness needs   |

## Security Features

### Credential Redaction

Credentials are **never** returned in API responses:

```typescript
toJSON() {
  const { credentials, ...result } = this;
  return {
    ...result,
    credentials: credentials ? '***REDACTED***' : undefined,
  };
}
```

### Encryption at Rest

Credentials should be encrypted before storage (future enhancement):

- Use envelope encryption (AWS KMS, Google Cloud KMS)
- Store encrypted blob in `credentials` field
- Decrypt only when needed by polling system

### No Uniqueness Constraint on (userId, integrationDomain)

A user can have multiple integrations of the same domain (e.g. several
crawlers pointed at different sites, or multiple Gmail connections).

## OAuth Flow

### Authorization

1. User clicks "Add Integration" for Gmail
2. Frontend calls `POST /v1/user-integration/oauth/gmail/authorize`
3. Backend generates OAuth URL and stores session state
4. User redirected to Google OAuth consent screen

### Callback

1. Google redirects to `GET /v1/user-integration/oauth/gmail/callback?code=...`
2. Backend exchanges code for tokens
3. Backend creates user-integration record with tokens
4. Backend redirects to frontend with success message

## Service Methods

### createOne

Create a new user-integration.

**Input:**

```typescript
{
  userId: string;
  integrationDomain: string;
  credentials: Record<string, any>;
  config?: Record<string, any>;
  meta?: Record<string, any>;
  status?: UserIntegrationStatus;
}
```

**Returns:** UserIntegration object (credentials redacted)

**Throws:**

- `UserIntegrationAlreadyExistsError` - User already has this integration

### readOne

Retrieve a specific user-integration by ID.

**Input:**

```typescript
{
  id: string;
}
```

**Returns:** UserIntegration object (credentials redacted)

**Throws:**

- `UserIntegrationNotFoundError` - Integration doesn't exist

### readMany

List user-integrations with optional filtering. With a `user`, it returns
every integration in that user's organization, not only their own; readOne,
updateOne and deleteOne are scoped the same way.

**Input:**

```typescript
{
  inUserIds?: string[];   // only these owners
  ninUserIds?: string[];  // leave out these owners
  integrationDomain?: string;
  status?: UserIntegrationStatus;
  syncStatus?: UserIntegrationSyncStatus;
  nextSyncAtLte?: Date;  // For polling system
  includeCredentials?: boolean;  // For polling system
  skip?: number;
  limit?: number;
}
```

**Returns:**

```typescript
{
  total: number;
  results: UserIntegration[];
}
```

### updateOne

Update integration configuration or state.

**Input:**

```typescript
{
  id: string;
  credentials?: Record<string, any>;
  config?: Record<string, any>;
  meta?: Record<string, any>;
  status?: UserIntegrationStatus;
  lastSyncAt?: Date;
  nextSyncAt?: Date;
  syncState?: Record<string, any>;
  syncStatus?: UserIntegrationSyncStatus;
  pollIntervalMinutes?: number;
}
```

**Returns:** Updated UserIntegration object

### deleteOne

Soft delete a user-integration.

**Input:**

```typescript
{
  id: string;
}
```

**Returns:** void

## Query Patterns

```sql
-- Get all active integrations for a user
SELECT * FROM user_integration
WHERE user_id = 'user_123'
AND deleted_at IS NULL;

-- Find integrations due for sync (polling query)
SELECT * FROM user_integration
WHERE next_sync_at <= NOW()
AND sync_status = 'active'
AND deleted_at IS NULL
ORDER BY next_sync_at ASC
LIMIT 100;

-- Get specific integration by ID
SELECT * FROM user_integration
WHERE id = 'ui_123'
AND deleted_at IS NULL;

-- Check if user already has Gmail integration
SELECT * FROM user_integration
WHERE user_id = 'user_123'
AND integration_domain = 'gmail'
AND deleted_at IS NULL;
```

## Relations

**Many-to-One:**

- UserIntegration → User (many integrations belong to one user)

**One-to-Many:**

- UserIntegration → UserIntegrationContent (one integration has many content records)

## API Endpoints

- `POST /v1/user-integration` - Create integration (non-OAuth)
- `GET /v1/user-integration` - List user's integrations
- `GET /v1/user-integration/:id` - Get specific integration
- `PATCH /v1/user-integration/:id` - Update integration config
- `DELETE /v1/user-integration/:id` - Remove integration
- `GET /v1/user-integration/oauth/:domain/authorize` - Start OAuth flow
- `GET /v1/user-integration/oauth/:domain/callback` - OAuth callback

## Notes

- Credentials are redacted in API responses via `toJSON()`
- One user can only connect each integration once (unique constraint)
- Soft deletes preserve referential integrity
- Polling system queries `next_sync_at` index for efficiency
- Integration classes define credential/config structure
- OAuth flow stores temporary state in session
