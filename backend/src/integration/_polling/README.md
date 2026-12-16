# Polling

Decides when each integration syncs, runs its tasks on Hatchet, and saves
what they return. Most files have a long header comment; this README is the
map of how they fit together.

## Two Sides

The work is split so the process that runs integration code never touches
the database:

- **API side** (`PollingModule`, `polling.module.ts`): the scheduler, the
  producer that enqueues tasks, result ingest, saving content, and the task
  ledger. Providers: `TaskRunnerService`, `TaskResultService`,
  `ResultIngestQueue`, `PollingScheduler`, `PollingProducer`,
  `PollingService`, `ContentReconciliationService`, `TaskMirrorService`. It
  exports `PollingService`, `PollingProducer`, `TaskRunnerService` and
  `ResultIngestQueue` (for the resync endpoints and the internal worker API).
- **Integration worker** (`IntegrationWorkerModule`,
  `integration-worker.module.ts`): runs `run-integration-task`. Providers:
  `TaskRunnerService`, `BackendClient`, `ResultSubmitter`,
  `TaskEventForwarder`, `PollingProcessor`. It imports no database,
  OpenSearch or HTTP module; everything it needs from the backend goes
  through `BackendClient` to the internal worker API
  (`/v1/internal/worker/*`, `v1/internal-worker/`).
  `integration-worker.module.spec.ts` boots it with no database to keep it
  that way.

`PURPOSE` (`common/config/secrets.ts`) picks what a process runs: unset runs
both in one process, `api` runs only the API side, and `integration` boots
`IntegrationWorkerModule` alone from `main.ts`, with no HTTP server.
`RUN_WORKERS=false` turns off all background work (`app.module.ts`).

## A Sync, Start to Finish

1. **Due check.** `PollingScheduler.checkForDuePolls()` runs every minute.
   `UserIntegrationService.readManyPolling()` returns up to 100 integrations
   in `active` or `error` status whose `lastSyncAt` is null or older than
   their `pollIntervalMinutes`, most overdue first. Each one with credentials
   gets `PollingProducer.createInitialPollTask()`.
2. **Enqueue.** The producer builds the job data (`userIntegrationId`,
   `userId`, `integrationDomain`, `credentials`, `config`, `syncState`,
   `pollIntervalMinutes`, `task`, `currentPriority`, `retryCount`) and a job
   id of `{domain}-{userIntegrationId}-{taskType}-{payloadHash}` (`-force` on
   a forced re-sync). It writes a `queued` row to the task ledger
   (`user_integration_content_task`) first; the ledger's partial unique
   index rejects a duplicate of a task that's still queued or running, and
   the producer skips the enqueue. Then `TaskRunnerService.add()` sends it to
   Hatchet. If the ledger write fails for any other reason, the producer
   enqueues anyway.
3. **Run.** `PollingProcessor.handleTask()` (registered with
   `taskRunner.process()`) loads the integration with
   `IntegrationLoaderService.getInstance()`. It passes the stored
   credentials plus the reserved keys `__config`, `__syncState`,
   `__integrationConfig` (fetched fresh with
   `backendClient.getIntegrationConfig()`) and `__forceRefetch`, the content
   lookups from `backendClient.contentLookupFor()`, and
   `backendClient.credentialService` for OAuth refresh. It calls
   `initialize()`, `runTask(task)`, and always `shutdown()`.
4. **Submit.** `ResultSubmitter.submit()` enqueues the result as the
   `ingest-integration-result` Hatchet task. A result over
   `MAX_QUEUED_RESULT_BYTES` (3 MB), or one whose enqueue fails, goes
   straight to the backend instead (`backendClient.applyResult()` →
   `POST /v1/internal/worker/results`).
5. **Apply.** `ResultIngestQueue` runs the ingest task on the API side, one
   at a time per integration, and calls `TaskResultService.applyResult()`,
   which in this order:
   1. saves the output: `PollingService.saveOutput()` drops outputs without
      an `id` and hands the rest to `ContentReconciliationService.reconcile()`;
   2. merges `syncState` into `user_integration.sync_state`
      (`PollingService.updateSyncState()`, shallow merge, `null` clears a key),
      only after the output it covers is saved;
   3. enqueues follow-up `tasks` (`PollingProducer.enqueueFollowUpTasks()`),
      so a child never starts before its parent's result is applied;
   4. calls `PollingService.updateLastSyncAt()` when the task produced output
      or queued no follow-ups. That sets `lastSyncAt`, `nextSyncAt` and
      status `active`, so the integration stops being due.

Applying a result twice is safe: unchanged outputs are no-ops, the state
merge repeats the same values, follow-ups go through the ledger's dedup,
and `lastSyncAt` is just set again.

## Saving Content

`ContentReconciliationService.reconcile()` reads the latest saved row for
every id in the batch once, then for each output:

- **`deleted: true`**: soft-deletes the saved row and removes it from
  OpenSearch and the embedding index. No saved row is a no-op.
- **Unchanged** (same `externalTimestamp`, `searchableText` and content):
  skipped, so nothing is re-indexed or re-embedded.
- **Changed**: updates the row in place, keeping its id, then re-indexes it.
- **New**: creates the row, then indexes it. Losing a race to a concurrent
  insert of the same id is skipped.

An OpenSearch or embedding failure is logged and never undoes the Postgres
write.

Nothing infers a delete from an id that stops appearing. Integrations emit
`deleted: true` themselves, usually after comparing a listing with
`getKnownExternalIds(prefix)`.

## Priority and Concurrency

The producer gives `start` tasks priority 1 and each follow-up generation
one more, up to 10. Hatchet has three levels, so `toHatchetPriority()` maps
1 to high, 2 and 3 to medium, and the rest to low: fresh syncs go first and
deep backfills last.

Each worker has `TASK_RUNNER_CONCURRENCY` slots (default 10). On top of
that, the Hatchet engine enforces two round-robin concurrency keys across
all workers (`taskRunnerConcurrency()`):

- per user-integration: at most `TASK_RUNNER_MAX_RUNS_PER_INTEGRATION`
  (default 4) at once, and integrations take turns for free slots, so one
  big backlog can't starve the rest;
- per shared resource: crawler tasks share `CRAWLER_BROWSER_SESSIONS`
  (default 1, must match the headless browser's own limit), Jellyfin
  image-subtitle OCR tasks share `TASK_RUNNER_MAX_OCR_RUNS` (default 2), and
  everything else is uncapped.

`add()` stamps the enqueuing process's limits onto the task input, so every
worker enforces the same values.

`WORKER_INTEGRATIONS` limits which domains a worker runs. Each worker
advertises a `run-<domain>` label per allowed domain and every task
requires its domain's label. Delayed retries lose that label, so a worker
that receives a task it may not run re-enqueues it instead of running it.

The `run-integration-task` definition sets a 1-hour execution timeout and a
168-hour schedule timeout, since OCR runs for minutes and backfills wait in
the queue for a long time.

## Errors

When `runTask` throws, `PollingProcessor` classifies the error:

- **Retryable** (`error.retryable === true`, HTTP 429/503/504, network error
  codes, or a timeout/connection-reset message): re-enqueued with
  `taskRunner.add(...retryJob(jobData, delayMs))`, up to 5 retries. The delay
  is exponential from 1 second, capped at 60 seconds, with jitter, and never
  shorter than a `Retry-After` header. The task itself returns success.
- **Auth** (`invalid_grant`, a revoked token, or 401):
  `backendClient.setSyncStatus(id, 'reauth_required')`. The scheduler stops
  polling the integration until the user reconnects.
- **Anything else**: `backendClient.setSyncStatus(id, 'error')`. Error
  integrations are still polled, and the next successful sync sets them back
  to `active`.

Auth and other failures are then thrown as `TaskExecutionFailedError`, and
Hatchet retries the task up to twice more with backoff.

## Task Ledger

`user_integration_content_task` is a queryable copy of what the queue is
doing. `TaskRunnerService` emits `waiting`, `active`, `completed` and
`failed`; `TaskMirrorService` writes them to the ledger on the API side.
Events from a separate integration worker are forwarded by
`TaskEventForwarder` (`POST /v1/internal/worker/task-event`) and re-emitted
there, with credentials, config and sync state stripped. Every 10 minutes
`TaskMirrorService.reconcile()` retires live rows Hatchet no longer has, so
a lost event can't block the producer's dedup.

## Manual Syncs

The resync module (`v1/user-integration-resync/`) uses the producer:

- `POST /v1/user-integration/sync/:userIntegrationId` queues a normal
  `start` now, sharing the scheduler's dedup.
- `POST /v1/user-integration/resync/:userIntegrationId` calls
  `createForcedPollTask()`, which sets `forceRefetch` on the job. It reaches
  every task in the chain as `__forceRefetch`, and each integration skips
  its own "already have this" checks.

## Files

- **`polling.module.ts`**, **`integration-worker.module.ts`**: the two
  modules above.
- **`polling.scheduler.ts`**: the once-a-minute due check. Its 10-minute
  `cleanupFinishedJobs()` cron calls `PollingProducer.cleanFinishedJobs()`,
  which is a no-op left from Bull.
- **`polling.producer.ts`**: enqueueing, job ids, ledger dedup, priority.
- **`polling.processor.ts`**: runs one task in the worker and classifies
  errors.
- **`polling.service.ts`**: `saveOutput()`, `updateSyncState()`,
  `updateLastSyncAt()`.
- **`content-reconciliation.service.ts`**: the create, update or delete
  decision per output.
- **`task-runner.service.ts`**: the Hatchet client: `add()`, `process()`,
  lifecycle events, priority mapping, concurrency keys, worker labels.
- **`task-result.service.ts`**: `applyResult()` and the `TaskResultMessage`
  shape.
- **`result-submitter.ts`**: the worker's side of the result channel.
- **`result-ingest.queue.ts`**: the API's side; runs the ingest task with 4
  slots and backs the `results` endpoint.
- **`result-ingest.task.ts`**: the ingest task's shared definition (3
  retries, 30-minute timeout, one at a time per integration), free of
  backend imports so the worker can load it.
- **`backend-client.ts`**: the worker's client for the internal worker API:
  content lookups (sent in batches under 64 KB), integration config, sync
  status, results, task events, and the OAuth refresh lock behind
  `credentialService.getOAuthCredentials()`. Configured by
  `BACKEND_INTERNAL_URL` and `WORKER_API_TOKEN`.
- **`content-lookup.ts`**: `UserIntegrationContentLookup`, the same three
  lookups backed directly by `UserIntegrationContentService`. The running
  code uses `BackendClient` instead; the reconciliation e2e tests
  (`backend/test/v1/user-integration-content/`) use this to run an
  integration against a real database in-process.
- **`task-event.ts`**, **`task-event-forwarder.ts`**,
  **`task-mirror.service.ts`**: the task ledger.
- **`polling.error.ts`**: typed errors such as `IntegrationNotFoundError`,
  `TaskExecutionFailedError` and `OutputSaveFailedError`.
- **`polling.log.ts`**: log message templates.

See `docs/developer-docs/integration/writing-integrations.md` and
`docs/developer-docs/integration/idempotency.md` for the integration-side
view.
