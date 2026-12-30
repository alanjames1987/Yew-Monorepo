# User Session

Login, logout, and the list of where someone is logged in.

There are two session tables, and it's worth keeping them apart:

- `session` (`backend/src/common/session/`) is express-session's store. It holds the session contents (`userId`, OAuth state and so on) and is what a request's cookie is actually checked against.
- `user_session` (this module) is a lookup record per login: which user, from which IP and browser, until when. It's what the API lists and what you delete to log a browser out.

Both are keyed by the express-session id (`req.session.id`), stored here as `session_id`.

## Data Model

### `user_session`

Defined in `entities/user-session.entity.ts`. Rows are hard-deleted.

| Column       | Type              | Notes                                            |
| ------------ | ----------------- | ------------------------------------------------ |
| `id`         | uuid              | Primary key                                      |
| `session_id` | varchar(255)      | The express-session id. Unique                   |
| `user_id`    | uuid              | Who logged in                                    |
| `ip_address` | varchar(255), null | `req.ip` at login                               |
| `user_agent` | text, null        | `User-Agent` at login                            |
| `expires_at` | timestamptz       | Login time plus 7 days                           |
| `created_at`, `updated_at` | timestamptz |                                         |

## Endpoints

Under `/v1/user-session`. Grants are on resource `userSession`. Note that `:id` here is the `session_id`, not the row's `id`.

| Method | Path   | Guard / grant              | What it does                                                                                   |
| ------ | ------ | -------------------------- | ---------------------------------------------------------------------------------------------- |
| POST   | `/`    | none, no login             | Logs in with `{ email, password }`. Sets `req.session.userId` and returns the session. 401 on bad credentials |
| GET    | `/`    | login, `userSession.read` | Lists unexpired sessions the caller can see. Optional `userId` filter, plus paging and sort |
| GET    | `/me`  | login, no grant            | The session this request's cookie belongs to                                                   |
| GET    | `/:id` | login, `userSession.read` | One session by `session_id`                                                                  |
| DELETE | `/me`  | login, no grant            | Logs out: deletes this session and destroys the express session. Returns `{ success: true }`   |
| DELETE | `/:id` | login, `userSession.delete` | Ends another session by `session_id` (e.g. logging out a different browser). 204           |

`POST /v1/user/sign-up` and `POST /v1/invitation/:id/sign-up` also call `createOne`, so a new account is logged in straight away.

## Service Methods

Rules are in `user-session.permission.ts`.

| Method                                  | Caller model                                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `createOne({ email, password, sessionId, ipAddress?, userAgent?, expiresAt })` | Open (it's the login). Verifies the argon2 hash and throws `InvalidCredentialsError` for a wrong email or password alike. If a row with that `sessionId` already exists (logging in again in the same browser), it's updated rather than duplicated |
| `readOne({ caller, sessionId })`        | `userSession.read`: your own sessions, or any org member's with `.others`. Throws `SessionNotFoundError` |
| `readMany({ caller, userId?, … })`      | `userSession.read`, same scope. Only returns sessions whose `expires_at` is in the future             |
| `deleteOne({ caller, sessionId })`      | `userSession.delete`, same scope. Deletes the `session` store row first (which logs that cookie out), then the `user_session` row |

The `/me` routes don't need a grant because the cookie itself proves the session is yours. The controller calls the service with a system caller (`CURRENT_SESSION`) and the request's own `req.session.id`.

## Expiry and Cleanup

`ExpiredRowCleanupService` (`backend/src/common/expired-row-cleanup/`) runs every 10 minutes and deletes expired rows from the `session` store (plus expired OAuth refresh locks and authorization codes). Reads of the store already ignore expired rows, so the job is only housekeeping.

It doesn't touch `user_session`. Expired `user_session` rows stay until they're deleted through this module; `readMany` just filters them out.

## Related Files

- `backend/src/common/session/` for the express-session store (`session.store.ts`, `session.service.ts`)
- `backend/src/common/expired-row-cleanup/expired-row-cleanup.service.ts`
- `../user/` for accounts
- `docs/developer-docs/backend/permission-recipes.md`
