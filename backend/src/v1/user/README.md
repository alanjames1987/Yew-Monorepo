# User

Accounts: who someone is, their email and their password hash. What they're allowed to do doesn't live here. Users belong to organizations through `organization_user` (`../organization-user/`), and their grants come from the organization (`organization_grant`; the member baseline is `MEMBER_PERMISSIONS` in `../permission/permission.list.ts`, and the owner holds `*`).

Login and sessions are in `../user-session/`.

## Data Model

### `user`

Defined in `entities/user.entity.ts`. Soft-deleted via `deleted_at`.

| Column       | Type         | Notes                                                                              |
| ------------ | ------------ | ---------------------------------------------------------------------------------- |
| `id`         | uuid         | Primary key                                                                        |
| `name`       | varchar(255) | Defaults to an empty string                                                        |
| `email`      | varchar(255) | Lowercased with whitespace stripped on write. Unique among non-deleted users       |
| `password`   | text         | argon2 hash. `select: false`, so it's never loaded unless asked for explicitly     |
| `created_at`, `updated_at`, `deleted_at` | timestamptz |                                                         |

The entity hashes `password` in a `@BeforeInsert`/`@BeforeUpdate` hook (skipped if it already starts with `$argon2`) and has `verifyPassword()`. `toJSON()` drops the password. API responses only ever carry `id`, `name`, `email`, `createdAt` and `updatedAt`.

## How Accounts Get Created

One way to sign up, one way to join (Trello BKWs6MvD). Every account owns at least one organization, so nobody is ever left in none.

1. **Signing up.** `POST /v1/user/sign-up` takes `name`, `email`, `password` and `organizationName`, and creates the account and an organization it owns (with its Main team) in one transaction, under a Postgres advisory lock so "is this the first account?" has one answer. It logs the account straight in. On first run the organization becomes the install's default (`OrganizationService.createForSignUp`). After that, sign-up needs `ALLOW_SIGNUP=true` (`isSignUpAllowed()` in `common/config/secrets.ts`, read on every call); otherwise it throws `UserSignUpClosedError`. `GET /v1/user/sign-up-status` returns `{ firstRun, canSignUp }`.
2. **From an invitation.** `InvitationService.signUpOne` calls `createOneForInvitation(values, manager)` inside its own transaction. That creates the account with the invited email and an organization it owns (`Personal` unless named). Joining the inviting organization is a separate yes, `InvitationService.acceptOne`.

There's also the `user:create` CLI command (`commands/user-create.ts`) for server admin recovery. It calls `createOneInDefault`, which puts the account in the default organization (`OrganizationService.addUserToDefault`) and, unless that made it the default organization's owner, gives it an organization of its own too.

Nobody can create an account for someone else: there's no `POST /v1/user`, and no `user.create` permission.

## Endpoints

Under `/v1/user`. Grants are on resource `user`.

| Method | Path                | Guard / grant              | What it does                                                                                   |
| ------ | ------------------- | -------------------------- | ---------------------------------------------------------------------------------------------- |
| GET    | `/sign-up-status`   | none, no login             | `{ firstRun, canSignUp }`                                                                      |
| POST   | `/sign-up`          | none, no login             | Creates an account and the organization it owns, and logs it in. 403 with code `SIGN_UP_CLOSED` after first run unless `ALLOW_SIGNUP` is on, 409 with code `USER_ALREADY_EXISTS` if the email is taken |
| GET    | `/`                 | login, `user.read`     | Lists users the caller can see                                                                 |
| GET    | `/me`               | login, no grant            | The caller's own account plus `permissions`, the list of permissions they hold anywhere (so the app can hide what they can't use; every request is still checked) |
| GET    | `/:id`              | login, `user.read`      | One user                                                                                       |
| PATCH  | `/:id`              | login, `user.update`    | Updates `name`. The controller only allows your own id (403 otherwise)                         |
| DELETE | `/:id`              | login, `user.delete`    | Deletes your own account; anyone else's is 403. 409 with code `ORGANIZATION_OWNER` while you own an organization, which every account does, so in practice this waits for organization deletion |

## Service Methods

Rules are in `user.permission.ts`. Every caller-facing method takes a `Caller`.

| Method                                      | Caller model                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `signUp({ name, email, password, organizationName })` | Open. Throws `UserSignUpClosedError` and `UserAlreadyExistsError`                      |
| `readSignUpStatus()`                        | Open                                                                                                 |
| `createOneInDefault({ name, email, password })` | System only; the `user:create` CLI command. Joins the default organization and owns one of its own |
| `createOneForInvitation(values, manager)`   | Internal; only `InvitationService.signUpOne` calls it                                                |
| `readMany({ caller, … })`                   | `user.read`: yourself, and with `user.read.others` everyone in those organizations (the people directory) |
| `readOne({ caller, id?, email? })`          | `user.read`, same scope. Throws `UserNotFoundError`                                               |
| `readOneMe({ caller })`                     | Your own row, no grant needed                                                                        |
| `updateOne({ caller, id, name? })`          | `user.update`: yourself, or members of an organization where you hold `.others`                  |
| `deleteOne({ caller, id })`                 | `user.delete`, your own account only (no `.others`)                                               |
| `updatePassword({ id? \| email? \| user?, password })` | System only; used by the `user:update-password` CLI command                               |

A row the caller can't reach is "not found", not forbidden.

### Deleting a User

`deleteOne` refuses with `UserOwnsOrganizationError` if the user owns any organization, so an organization always has an owner. Since every account owns one, deleting an account really waits for organization deletion, which isn't built yet (part of the hosted sign-up epic). Otherwise it soft-deletes the user, removes their `organization_user` rows, and then deletes each of their user integrations through `UserIntegrationService.deleteOne`, which in turn soft-deletes the content.

## Errors

From `user.error.ts`: `UserNotFoundError` (404), `UserSignUpClosedError` (403), `UserAlreadyExistsError` (409), `UserOwnsOrganizationError` (409), plus `UserEmailNotFoundError` and `UserInvalidCredentialsError`, which are defined but not thrown anywhere.

## Related Files

- `commands/user-create.ts`, `commands/user-update-password.ts`
- `../organization/`, `../organization-user/`, `../invitation/`
- `../user-session/` for login
- `docs/developer-docs/backend/permission-recipes.md`
