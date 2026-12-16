# User Integration Content

Every item an integration syncs (an email, a calendar event, a crawled page, an FTP file, a Jellyfin subtitle track, a Trello card) is stored here as one row. Postgres is the source of truth; search runs on OpenSearch copies of these rows.

Users only read content through this module. Writes come from the polling workers via `ContentReconciliationService` (`backend/src/integration/_polling/content-reconciliation.service.ts`), which decides create, update or delete for each item a task returns.

## Data Model

### `user_integration_content`

Defined in `entities/user-integration-content.entity.ts`. Soft-deleted via `deleted_at`.

| Column                | Type               | Notes                                                                                          |
| --------------------- | ------------------ | ---------------------------------------------------------------------------------------------- |
| `id`                  | uuid               | Primary key                                                                                    |
| `user_id`             | uuid               | Owner, same as the user integration's owner                                                    |
| `user_integration_id` | uuid               | The connection that synced it                                                                  |
| `integration_domain`  | varchar(255)       | e.g. `gmail`, `google-calendar`, `crawler`, `ftp`                                              |
| `integration_version` | varchar(100), null | The manifest `version` that produced the row, so a later migration can target one version's output. Older rows are null |
| `content`             | jsonb              | The item itself, in whatever shape the integration defines                                     |
| `content_size`        | int, null          | Byte length of `content` as JSON, computed on create and update                                |
| `external_id`         | varchar(500), null | The item's id in the source system (Gmail message id, file path, URL)                          |
| `external_timestamp`  | timestamptz, null  | When the item was created or sent in the source system                                         |
| `searchable_text`     | text, null         | Produced by the integration during ingestion; what gets indexed                                |
| `created_at`, `updated_at`, `deleted_at` | timestamptz |                                                                                      |

Indexes worth knowing:

- A partial unique index on `(user_integration_id, external_id)` where `deleted_at IS NULL AND external_id IS NOT NULL`. It closes the check-then-insert race when two tasks save the same item; `createOne` turns the violation into `UserIntegrationContentDuplicateError`.
- A composite foreign key from `(user_id, user_integration_id)` to `user_integration (user_id, id)` (added by a migration, not modeled in the entity), so content can't point at someone else's integration.

All content is stored inline in `content`. There's no external storage.

## Search Indexing

After each create or update, `ContentReconciliationService` writes the row to three places, each in its own try/catch so an index problem never undoes the Postgres write:

- the per-document content index, via `OpenSearchContentService.indexOne` (`opensearch-content.service.ts`). The index is `USER_INTEGRATION_CONTENT_INDEX`, which is `${OPENSEARCH_INDEX}_alias` (default `user_integration_content_alias`);
- the BM25 chunk index, via `ContentChunkIndexerService` in `../search/chunking/`;
- the vector index of each embedding config attached to the integration, via `EmbeddingIndexerService` in `../user-integration-embedding-config/`.

Deletes cascade the same way. `softDeleteByUserIntegrationId` (used when a whole integration is deleted) removes rows from the content index and the embedding indexes; search also stops reaching that integration's content because its connection is gone from the caller's scope.

See `../search/README.md` for how these indexes are queried.

## Endpoints

Under `/v1/user-integration-content`, login required, grants on resource `userIntegrationContent`.

| Method | Path   | Grant      | What it does                                                                                             |
| ------ | ------ | ---------- | -------------------------------------------------------------------------------------------------------- |
| GET    | `/`    | `readMany` | Lists content. Filters: `inIds`/`ninIds`, `inUserIds`/`ninUserIds`, `inUserIntegrationIds`/`ninUserIntegrationIds`, `inIntegrationDomains`/`ninIntegrationDomains`, `inExternalIds`/`ninExternalIds`, `createdAtFrom`/`To`, `updatedAtFrom`/`To`, plus `skip`, `limit`, `sortKey`, `sortValue` |
| GET    | `/:id` | `readOne`  | One content row. 404 if it doesn't exist or the caller can't reach it                                    |

Sortable keys are listed in `USER_INTEGRATION_CONTENT_SORT_KEYS`.

## Service Methods

Rules come from `user-integration-content.permission.ts`.

| Method                                        | Caller model                                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `readMany({ caller, … })`                     | `readMany`; your own content plus content of integrations shared with a team you're on               |
| `readOne({ caller, id })`                     | `readOne`; same scope. Throws `UserIntegrationContentNotFoundError`                                  |
| `createOne(values)`                           | System only (workers). Takes `integrationVersion` and computes `contentSize`                         |
| `updateOne(values)`                           | System only. Updates `content`, `externalTimestamp`, `searchableText` in place on the same id        |
| `softDeleteOne(id)`                           | System only. Used when a source reports one item gone (a cancelled event, a trashed email)           |
| `softDeleteByUserIntegrationId(userIntegrationId)` | Internal; called by `UserIntegrationService.deleteOne`                                          |
| `readLatestByExternalIds({ userIntegrationId, externalIds })` | System only. What reconciliation diffs a batch against                                |
| `readKnownExternalIdsByPrefix({ userIntegrationId, prefix })` | System only. Lets an integration that lists a whole namespace (an FTP directory, a crawled URL tree) spot removals |

## Related Files

- `opensearch-content.service.ts` for the per-document OpenSearch index
- `user-integration-content.error.ts`. `UserIntegrationContentLargeContentWarning` is defined there but nothing throws it
- `planning/` holds older storage design notes; they're not a description of the current code
- `backend/src/integration/_polling/content-reconciliation.service.ts`
- `docs/developer-docs/backend/permission-recipes.md`
