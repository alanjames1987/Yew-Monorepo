# User

The user service manages user accounts for the application. Each user has a unique email address, password (hashed with Argon2), and basic profile information. Users are the top-level entity - everything in the system (sessions, integrations, content) belongs to a user.

## Design Philosophy

Following patterns from **Home Assistant** and **N8N**, we use:
- **Argon2 password hashing** for secure credential storage
- **Soft deletes** to preserve data integrity when users are removed
- **Email normalization** to prevent duplicate accounts
- **Unique constraint on email** (excluding soft-deleted records)

## Schema

| Field          | Type      | Indexed | Description                                                      |
| -------------- | --------- | ------- | ---------------------------------------------------------------- |
| **id**         | UUID      | ✅ PK   | Unique user identifier                                           |
| **name**       | varchar   | ❌      | User's display name                                              |
| **email**      | varchar   | ✅ UQ   | User's email address (unique, normalized to lowercase)           |
| **password**   | text      | ❌      | Argon2-hashed password (excluded from SELECT by default)         |
| **created_at** | timestamp | ❌      | When the user account was created                                |
| **updated_at** | timestamp | ❌      | When the user account was last updated                           |
| **deleted_at** | timestamp | ❌      | Soft delete timestamp (null for active users)                    |

## Example Record

```json
{
  "id": "user_123",
  "name": "John Doe",
  "email": "john.doe@example.com",
  "createdAt": "2025-10-10T10:00:00Z",
  "updatedAt": "2025-10-10T10:00:00Z",
  "deletedAt": null
}
```

**Note:** Password field is never returned in JSON responses (excluded via `toJSON()` method).

## Security Features

### Password Hashing

Passwords are hashed using **Argon2** before being stored:

```typescript
@BeforeInsert()
@BeforeUpdate()
async hashPassword() {
  // Only hash if password was modified
  if (this.password && !this.password.startsWith('$argon2')) {
    this.password = await argon2.hash(this.password);
  }
}
```

### Email Normalization

Emails are automatically normalized to prevent duplicates:

```typescript
transformer: {
  to: (value: string) => {
    return value?.replace(/[\t\s]+/g, '').toLowerCase() || '';
  },
  from: (value: string) => value,
}
```

This ensures:
- `John.Doe@Example.com` → `john.doe@example.com`
- `john.doe@example.com ` → `john.doe@example.com` (removes whitespace)

### Password Verification

Passwords are verified using Argon2's built-in verification:

```typescript
async verifyPassword(plainPassword: string): Promise<boolean> {
  try {
    return await argon2.verify(this.password, plainPassword);
  } catch {
    return false;
  }
}
```

### Soft Deletes

Users are soft-deleted to preserve referential integrity:
- Setting `deleted_at` timestamp instead of hard deletion
- Unique constraint on email excludes soft-deleted records
- Allows same email to be reused after account deletion

## Service Methods

### createOne

Create a new user account.

**Input:**
```typescript
{
  name: string;
  email: string;
  password: string;
}
```

**Returns:** User object (without password)

**Throws:**
- `UserAlreadyExistsError` - Email already registered

### readOne

Retrieve a user by ID or email.

**Input:**
```typescript
{
  id?: string;
  email?: string;
}
```

**Returns:** User object

**Throws:**
- `UserNotFoundError` - User doesn't exist

### readOneMe

Retrieve the currently authenticated user.

**Input:**
```typescript
{
  user: User; // From auth context
}
```

**Returns:** User object

### readMany

Retrieve multiple users with pagination and filtering.

**Input:**
```typescript
{
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: 'asc' | 'desc';
  createdAtFrom?: Date;
  createdAtTo?: Date;
}
```

**Returns:**
```typescript
{
  total: number;
  results: User[];
}
```

### updateOne

Update user profile information (currently only name).

**Input:**
```typescript
{
  id: string;
  name?: string;
}
```

**Returns:** Updated user object

**Throws:**
- `UserNotFoundError` - User doesn't exist

### updatePassword

Update a user's password (CLI only, not exposed via API).

**Input:**
```typescript
{
  id?: string;
  email?: string;
  password: string;
}
```

**Returns:** User object

**Throws:**
- `UserNotFoundError` - User doesn't exist

### deleteOne

Soft delete a user account.

**Input:**
```typescript
{
  id: string;
}
```

**Returns:** void

**Throws:**
- `UserNotFoundError` - User doesn't exist

## Query Patterns

```sql
-- Find user by email (for login)
SELECT * FROM "user"
WHERE email = 'john.doe@example.com'
AND deleted_at IS NULL;

-- Find user by ID
SELECT * FROM "user"
WHERE id = 'user_123'
AND deleted_at IS NULL;

-- List all active users with pagination
SELECT * FROM "user"
WHERE deleted_at IS NULL
ORDER BY created_at DESC
LIMIT 10 OFFSET 0;

-- Count active users
SELECT COUNT(*) FROM "user"
WHERE deleted_at IS NULL;
```

## Relations

**One-to-Many:**
- User → UserSession (one user has many sessions)
- User → UserIntegration (one user has many integrations)
- User → UserIntegrationContent (one user has many content records)
- User → SearchQuery (one user has many search queries)

## API Endpoints

- `POST /v1/user` - Create new user (registration)
- `GET /v1/user` - List users with pagination (admin only)
- `GET /v1/user/me` - Get current user profile
- `GET /v1/user/:id` - Get user by ID (admin only)
- `PATCH /v1/user/:id` - Update user profile
- `DELETE /v1/user/:id` - Delete user account

## Notes

- Password field is excluded from SELECT queries by default (security)
- Password field is never returned in JSON responses (via `toJSON()`)
- Email uniqueness constraint excludes soft-deleted records
- Argon2 is used for password hashing (more secure than bcrypt)
- The `updatePassword` method is only used by CLI, not exposed via API
