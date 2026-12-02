# User Session

The user-session service manages authentication sessions for logged-in users. Everything is in PostgreSQL, in two tables with different jobs:

- **`session`** is express-session's store (`src/common/session/`). Every request's cookie is checked against it.
- **`user_session`** is for looking up a user's sessions, so they can be listed and revoked. It is not a session store.

## Design Philosophy

Following patterns from **Home Assistant** and **N8N**, we use:

- **Session-based auth** - Traditional cookie sessions rather than JWT
- **Express-session integration** - Compatible with standard Node.js session middleware
- **Session management UI** - Users can view and revoke their active sessions

## How It Works

1. **Login (createOne):**
   - Validates email/password
   - Creates the `user_session` row
   - Express-session saves the `session` row

2. **Request Authentication:**
   - Express-session looks up the session ID from the cookie in `session`
   - If it's there and not expired, the request proceeds with user context

3. **Logout (deleteOne):**
   - Deletes the `session` row, then the `user_session` row
   - Clears session cookie

4. **Session Expiration:**
   - An expired `session` row is treated as missing, and a cleanup job deletes it
   - `user_session` rows remain for audit trail
   - `readMany` only returns non-expired sessions

## Schema

| Field          | Type      | Indexed | Description                                                    |
| -------------- | --------- | ------- | -------------------------------------------------------------- |
| **id**         | UUID      | ✅ PK   | Unique database record identifier                              |
| **session_id** | varchar   | ✅ UQ   | Session ID from express-session (also the `session` row's key) |
| **user_id**    | UUID      | ✅ FK   | References the user who owns this session                      |
| **ip_address** | varchar   | ❌      | IP address of the client (for security tracking)               |
| **user_agent** | text      | ❌      | User agent string of the client (for device identification)    |
| **expires_at** | timestamp | ❌      | When the session expires (after this, session is invalid)      |
| **created_at** | timestamp | ❌      | When the session was created (login time)                      |
| **updated_at** | timestamp | ❌      | When the session was last updated                              |

## Example Record

```json
{
  "id": "session_db_123",
  "sessionId": "abc123xyz789",
  "userId": "user_123",
  "ipAddress": "192.168.1.1",
  "userAgent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ...",
  "expiresAt": "2025-10-17T10:00:00Z",
  "createdAt": "2025-10-10T10:00:00Z",
  "updatedAt": "2025-10-10T10:00:00Z"
}
```

## Service Methods

### createOne (Login)

Authenticates user and creates a new session.

**Input:**

```typescript
{
  email: string;
  password: string;
  sessionId: string;      // From express-session
  ipAddress?: string;     // From request
  userAgent?: string;     // From request headers
  expiresAt: Date;        // Session expiration
}
```

**Returns:** UserSession object

**Throws:**

- `InvalidCredentialsError` - Email or password incorrect

**Flow:**

1. Looks up user by email
2. Verifies password with Argon2
3. Creates the `user_session` row
4. Express-session saves the `session` row

### readOne

Retrieve a specific session for a user.

**Input:**

```typescript
{
  userId: string;
  sessionId: string;
}
```

**Returns:** UserSession object

**Throws:**

- `SessionNotFoundError` - Session doesn't exist or doesn't belong to user

### readMany

List all active sessions for a user with pagination.

**Input:**

```typescript
{
  userId: string;
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: 'asc' | 'desc';
}
```

**Returns:**

```typescript
{
  total: number;
  results: UserSession[];
}
```

**Note:** Only returns non-expired sessions (`expiresAt > now`)

### deleteOne (Logout)

Delete a session's `session` and `user_session` rows.

**Input:**

```typescript
{
  sessionId: string;
}
```

**Returns:** void

**Flow:**

1. Deletes the `session` row
2. Deletes the `user_session` row
3. Clears session cookie (handled by controller)

## Query Patterns

```sql
-- Get all active sessions for a user
SELECT * FROM user_session
WHERE user_id = 'user_123'
AND expires_at > NOW()
ORDER BY created_at DESC;

-- Find session by session ID
SELECT * FROM user_session
WHERE session_id = 'abc123xyz789';

-- Count active sessions for a user
SELECT COUNT(*) FROM user_session
WHERE user_id = 'user_123'
AND expires_at > NOW();

-- Find sessions from specific IP
SELECT * FROM user_session
WHERE user_id = 'user_123'
AND ip_address = '192.168.1.1'
AND expires_at > NOW();
```

## Session Management UI

Users can view and manage their active sessions:

**List Sessions:**

- Shows device (parsed from user agent)
- Shows location (from IP address)
- Shows last active time
- Shows current session (highlighted)

**Revoke Session:**

- User clicks "Revoke" on any session
- Calls `DELETE /v1/user-session/:id`
- The `session` and `user_session` rows are deleted
- If revoking current session, user is logged out

## Security Features

### IP Address Tracking

Sessions record the IP address of the client:

- Helps detect suspicious login locations
- Can be used for geo-based alerts
- Displayed in session management UI

### User Agent Tracking

Sessions record the user agent string:

- Helps identify device type (mobile, desktop, browser)
- Can be used to detect suspicious devices
- Displayed in session management UI as "Chrome on Mac", etc.

### Expiration

Sessions have hard expiration time:

- Set at login time (typically 7 days)
- Checked on every request by express-session
- A cleanup job removes expired `session` rows
- `user_session` queries filter expired sessions

## Relations

**Many-to-One:**

- UserSession → User (many sessions belong to one user)

## API Endpoints

- `POST /v1/user-session` - Create session (login)
- `GET /v1/user-session` - List user's active sessions
- `GET /v1/user-session/:id` - Get specific session details
- `DELETE /v1/user-session/:id` - Delete session (logout/revoke)

## Notes

- Sessions are NOT soft-deleted (hard delete only)
- Express-session manages the `session` table automatically
- Session ID is unique across all users
- Users can have multiple concurrent sessions
- Deleting a session also deletes its `session` row, which logs it out
