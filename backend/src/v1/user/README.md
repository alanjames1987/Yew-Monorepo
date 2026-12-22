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

There are three ways in, and each one decides the organization differently:

1. **First run.** `GET /v1/user/bootstrap-status` returns `{ deploymentMode, canCreateFirstUser }`; `canCreateFirstUser` is true while the `user` table is empty. The frontend then calls `POST /v1/user/bootstrap`, which creates the account under a Postgres advisory lock (so two first-run requests can't both win), logs it straight in, and leaves it in no organization. The next step is `POST /v1/organization/bootstrap`, where this account creates the first organization and becomes its owner.
2. **By an admin.** `POST /v1/user` names an `organizationId` and a `teamId`, like an invitation. It needs `user.createOne` in that organization, plus `organizationUser.createOne` there (and `teamUser.createOne` for a team other than Main), so an account can't land where the admin couldn't add someone. The team has to be in that organization (404 otherwise). The account, its membership (which puts it on the Main team) and the chosen team are created in one transaction, so an account never exists outside every organization and nothing is half-made on failure.
3. **By invitation.** `InvitationService.acceptOne` calls `createOneForInvitation(values, manager)` inside its own transaction, then adds the person to the organization and team itself.

There's also the `user:create` CLI command (`commands/user-create.ts`) for server admin recovery. It calls `createOneInDefault`, which puts the account in the default organization (`OrganizationService.addUserToDefault`).

## Endpoints

Under `/v1/user`. Grants are on resource `user`.

| Method | Path                | Guard / grant              | What it does                                                                                   |
| ------ | ------------------- | -------------------------- | ---------------------------------------------------------------------------------------------- |
| GET    | `/bootstrap-status` | none, no login             | `{ deploymentMode: 'homelab', canCreateFirstUser }`                                            |
| POST   | `/bootstrap`        | none, no login             | Creates the first user and logs them in. 409 with code `FIRST_USER_ALREADY_CREATED` once any user exists |
| POST   | `/`                 | login, `user.createOne`    | Creates an account in `organizationId`, on its Main team and `teamId`. 400 if either is missing, 403 without the grants there (an unknown organization too), 404 if the team isn't in it, 409 if the email is taken |
| GET    | `/`                 | login, `user.readMany`     | Lists users the caller can see                                                                 |
| GET    | `/me`               | login, no grant            | The caller's own account plus `permissions`, the list of permissions they hold anywhere (so the app can hide what they can't use; every request is still checked) |
| GET    | `/:id`              | login, `user.readOne`      | One user                                                                                       |
| PATCH  | `/:id`              | login, `user.updateOne`    | Updates `name`. The controller only allows your own id (403 otherwise)                         |
| DELETE | `/:id`              | login, `user.deleteOne`    | Deletes an account. The controller only allows your own id (403 otherwise). 409 with code `ORGANIZATION_OWNER` if they own an organization |

## Service Methods

Rules are in `user.permission.ts`. Every caller-facing method takes a `Caller`.

| Method                                      | Caller model                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `createOne({ caller, name, email, password, organizationId, teamId })` | Needs `user.createOne` in `organizationId`; `OrganizationUserService` and `TeamUserService` check their own grants. Throws `UserTeamNotFoundError` |
| `createOneInDefault({ name, email, password })` | System only; the `user:create` CLI command. Joins the default organization                    |
| `createOneForInvitation(values, manager)`   | Internal; only `InvitationService.acceptOne` calls it                                                |
| `createBootstrap(values)`                   | Open, first run only. Throws `UserFirstUserAlreadyCreatedError` once any user exists                 |
| `readBootstrapStatus()`                     | Open                                                                                                 |
| `readMany({ caller, … })`                   | `user.readMany`: yourself, and with `user.readMany.others` everyone in those organizations (the people directory) |
| `readOne({ caller, id?, email? })`          | `user.readOne`, same scope. Throws `UserNotFoundError`                                               |
| `readOneMe({ caller })`                     | Your own row, no grant needed                                                                        |
| `updateOne({ caller, id, name? })`          | `user.updateOne`: yourself, or members of an organization where you hold `.others`                  |
| `deleteOne({ caller, id })`                 | `user.deleteOne`, same scope                                                                         |
| `updatePassword({ id? \| email? \| user?, password })` | System only; used by the `user:update-password` CLI command                               |

A row the caller can't reach is "not found", not forbidden.

### Deleting a User

`deleteOne` refuses with `UserOwnsOrganizationError` if the user owns any organization; ownership has to be transferred first so an organization always has an owner. Otherwise it soft-deletes the user, removes their `organization_user` rows, and then deletes each of their user integrations through `UserIntegrationService.deleteOne`, which in turn soft-deletes the content.

## Errors

From `user.error.ts`: `UserNotFoundError` (404), `UserTeamNotFoundError` (404), `UserAlreadyExistsError` (409), `UserFirstUserAlreadyCreatedError` (409), `UserOwnsOrganizationError` (409), plus `UserEmailNotFoundError` and `UserInvalidCredentialsError`, which are defined but not thrown anywhere.

## Related Files

- `commands/user-create.ts`, `commands/user-update-password.ts`
- `../organization/`, `../organization-user/`, `../invitation/`
- `../user-session/` for login
- `docs/developer-docs/backend/permission-recipes.md`
