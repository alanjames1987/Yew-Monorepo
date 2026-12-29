# Idempotency and Data Synchronization

## The Problem

Integrations sync the same sources over and over. Without de-duplication, every poll would store another copy of the same emails, pages and files, and spend API quota and bandwidth downloading content Yew Search already has. Running a sync twice must have the same effect as running it once.

Yew Search handles this at two levels:

1. **Storage** - The platform never stores two rows for the same item, and doesn't rewrite a row that hasn't changed. This holds whatever the integration does.
2. **Fetching** - Integrations ask what Yew Search already has before they download, so they can skip the API calls too. This is an optimization, not what keeps the data correct.

## Storage: Unique Index and Reconciler Upsert

Every output an integration returns carries an `id`, the source's own stable id (a Gmail message id, a URL, a file path). It's saved as `external_id` in `user_integration_content`.

- A unique partial index on (`user_integration_id`, `external_id`), for rows where `deleted_at` is null and `external_id` is set, prevents duplicate rows (`backend/src/v1/user-integration-content/entities/user-integration-content.entity.ts`).
- `PollingService.saveOutput()` drops outputs without an `id`, then hands the rest to `ContentReconciliationService.reconcile()` (`backend/src/integration/_polling/content-reconciliation.service.ts`).
- For each output, the reconciler looks up the latest row with that `external_id`:
  - `deleted: true` - Soft-delete the row, if there is one, and remove it from OpenSearch and the embedding chunks. No row means nothing to do.
  - No existing row - Create one, then index it.
  - Existing row, unchanged - Skip it. A row is unchanged when `external_timestamp`, `searchable_text` and the full `content` JSON all match.
  - Existing row, changed - Update the same row in place, then re-index it, so the OpenSearch document and embedding chunks are overwritten rather than duplicated.
- If two tasks insert the same `external_id` at once, the loser hits the unique index and is skipped. Its data is applied on the next poll.

So the integration's job is to use a stable `id`. An `id` built from the current time, or a random value, creates a new row on every run.

## Fetching: Content Lookups

Integrations run on Hatchet workers that don't connect to the database. Instead, `PollingProcessor` gives each integration instance lookup functions built by `BackendClient.contentLookupFor(userIntegrationId)` (`backend/src/integration/_polling/backend-client.ts`). Each one calls the backend's internal worker API (`/v1/internal/worker/...`, guarded by `WORKER_API_TOKEN`), sending ids in batches of up to 64 KB:

| Method on `BaseIntegration` | Internal Endpoint | Returns |
|---|---|---|
| `this.contentExists(externalIds)` | `content/exists` | `Set<string>` of the ids Yew Search already has |
| `this.getContentState(externalIds)` | `content/states` | `Map<string, ContentState>` with `externalTimestamp`, `createdAt`, `content` and `searchableText` per known id |
| `this.getKnownExternalIds(prefix)` | `content/known-external-ids` | `Set<string>` of every non-deleted id starting with `prefix` |

The integration only sees these function shapes (`ContentExistenceChecker`, `ContentStateReader` and `KnownExternalIdsReader` in `backend/src/integration/_base/main.ts`), so it doesn't import any backend service.

### Skip What You Have

Gmail filters each page of message ids before creating download tasks (`gmail/src/main.ts`):

```typescript
const existingIds = this.forceRefetch
  ? new Set<string>()
  : await this.contentExists(messageIds);

const newMessages = messages.filter((m) => {
  return !existingIds.has(m.id!);
});
```

### Re-Fetch When Your Copy Is Old

Crawler, FTP and SMB use `getContentState()` to decide by age, following their `refreshMode` setting:

| `refreshMode` | Behavior |
|---|---|
| `new_only` (default) | Fetch only ids Yew Search doesn't have |
| `stale_only` | Also fetch ids whose copy is older than `refreshIntervalMinutes` (default 1440) |
| `always` | Fetch everything on every sync |

Jellyfin compares the Etag it stored with each item's current Etag and re-downloads only changed items. It also stores a hash of each item's description: when only that differs, it rebuilds the record from the stored dialogue instead of downloading the subtitle again.

### Detect Removed Items

`getKnownExternalIds(prefix)` lets an integration that lists a whole namespace find ids that disappeared. FTP and SMB compare a directory listing with the known ids under that directory's path and emit `deleted: true` for the missing ones, including everything under a missing subdirectory. Jellyfin does the same per item with the `jellyfin:<itemId>:` prefix, and refuses to delete anything in a run where more than 10% of known items would go at once.

## Forcing a Re-Sync

A user can force a full re-pull from the integration's page, which calls `POST /v1/user-integration/resync/:userIntegrationId`. `PollingProducer.createForcedPollTask()` enqueues a `start` task with `forceRefetch` set, and every follow-up task in that chain inherits it. The integration reads it as `this.forceRefetch` (from `credentials.__forceRefetch`) and ignores its own skip logic:

- Gmail ignores the stored `historyId` and walks the whole mailbox, without the `contentExists` filter.
- Google Calendar ignores the stored sync token.
- Crawler, FTP and SMB re-fetch everything the run reaches, ignoring `refreshMode`.
- Jellyfin ignores stored Etags and description hashes.

`forceRefetch` is never saved to `sync_state`, so the next normal poll goes back to skipping. There is no per-id force. The storage rules above still apply during a forced re-sync, so unchanged rows are not rewritten.

`POST /v1/user-integration/sync/:userIntegrationId` is different: it starts a normal sync now, with the integration's usual skip logic.

## Summary

- **Stable ids** - Use the source's own id for every output. The unique index and the reconciler handle the rest.
- **Decoupled** - Integrations get lookup functions, not database access.
- **Bulk** - Lookups take arrays of ids and are batched over the internal worker API.
- **Optional** - Skipping is up to each integration, and `forceRefetch` turns it off for one sync.
