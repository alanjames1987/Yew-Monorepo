# Polling

## The Story

Once a minute, `PollingScheduler` wakes up and asks `UserIntegrationService` which integrations haven't synced recently enough. For each one that's due, `PollingScheduler` checks that credentials actually exist, then calls `PollingProducer.createInitialPollTask(integration)` to queue up a fresh `'start'` task.

`PollingProducer` takes that task and drops it onto the shared `task-runner` Bull queue in Redis, giving it a deterministic id built from the integration, the task type, and the task's payload - so if the same task ever gets queued twice while the first one is still running, Bull deduplicates the second one away for free, no extra logic required.

`PollingProcessor` is always watching that queue, and up to ten jobs can run at once (its `@Process` decorator sets `concurrency: 10`). When a job comes off the queue, `PollingProcessor.handleTask` asks `IntegrationLoaderService` to load the actual integration plugin for that job's domain - crawler, gmail, ftp, whatever it is - initializes it, and calls the plugin's own `runTask(task)` method. What "running a task" actually means is entirely up to that plugin: it might crawl a page and find more pages to crawl, or list a folder and find new files sitting in it. Whatever it finds comes back in one consistent shape either way: an `output` array of things it found, and, optionally, a `tasks` array of more tasks that need to run next.

If there's anything in `output`, `PollingProcessor` hands it to `PollingService.saveOutput`, which is where content actually becomes real, queryable data. For each item, `PollingService` checks `UserIntegrationContentService` for whether something's already been saved for it and hasn't changed, skipping it if so. Otherwise it makes sure the content is in the right shape, writes it to Postgres via `UserIntegrationContentService.createOne`, and then tries to make it searchable, through `ElasticsearchContentService` for full-text search and `EmbeddingIndexerService` for vector embeddings. Neither of those last two calls is allowed to undo the save if it fails - a search-indexing problem just gets logged and skipped, not treated as a reason to lose the data that was already written.

If there's anything in `tasks`, `PollingProcessor` hands those to `PollingProducer.enqueueFollowUpTasks`, which queues each one with a slightly lower priority than the task that spawned it. That means a long chain of follow-up tasks gradually loses precedence to fresher work, which keeps one integration's backlog from starving everyone else's sync.

Once a chain of tasks is genuinely finished - either it found new output, or there's nothing left to queue behind it - `PollingProcessor` calls `PollingService.updateLastSyncAt`, which is the one thing that makes that integration stop showing up as "due" the next time `PollingScheduler` runs its check.

If the plugin's `runTask` call throws instead, `PollingProcessor` has to work out what kind of failure it is. A timeout or a rate limit gets automatically retried, via `PollingProducer.enqueueRetryTask`, with a growing delay, before it's ever treated as a real failure. An expired or revoked auth token gets flagged via `UserIntegrationService.updateOne({ syncStatus: REAUTH_REQUIRED })` so the integration shows up as needing reauthorization, instead of just quietly failing forever. Anything else is a genuine failure - `PollingProcessor` logs it and throws a `TaskExecutionFailedError`, which is what Bull records as a failed job.

Running alongside all of this, `PollingProducer` is also watching the queue itself for problems that have nothing to do with any single task: a dropped Redis connection, a job that stalls, or - the one real incident this system was actually built to prevent - a finished job whose id never got freed up properly, which would otherwise silently block that exact task from ever running again. When that happens, `PollingProducer`'s `'duplicated'`-event listener notices and frees the stuck job up on its own, and a second method, `cleanFinishedJobs`, runs on its own 10-minute schedule (called from `PollingScheduler.cleanupFinishedJobs`) as a backup in case that self-healing doesn't catch everything.

## How It Actually Works

Each file's own header comment has a full step-by-step with exact function signatures and object shapes - this section is about how the files call into each other, not a repeat of what's inside any one of them.

### 1. Wiring - `polling.module.ts`

Registers the Bull `task-runner` queue against Redis, sets its global defaults (max 10 jobs/second, `removeOnComplete`/`removeOnFail: true`), and declares the four providers below. Only `PollingService` is exported for use outside this directory - the other three run purely because they're registered here, not because anything calls them directly.

### 2. Deciding what's due - `polling.scheduler.ts`

`PollingScheduler.checkForDuePolls()` runs every minute (`@Cron(EVERY_MINUTE)`). It calls `UserIntegrationService.readManyPolling()` to get every `UserIntegration` whose `lastSyncAt` is null or older than its own `pollIntervalMinutes`. For each one with credentials, it calls `PollingProducer.createInitialPollTask(integration)`. A second cron, `cleanupFinishedJobs()`, runs every 10 minutes and calls `PollingProducer.cleanFinishedJobs(5 * 60 * 1000, 'cron')` as a backstop.

### 3. Getting a task onto the queue - `polling.producer.ts`

`PollingProducer.createInitialPollTask(integration: UserIntegration)` builds a `{ type: 'start', payload: {} }` task, computes a deterministic job id via the private `generateJobId(integrationDomain, userIntegrationId, task)`, and calls `queue.add('run-integration-task', jobData, { jobId, priority: 1, ... })`. `jobData` is the exact object `PollingProcessor.handleTask` later destructures: `{ userIntegrationId, userId, integrationDomain, credentials, config, syncState, pollIntervalMinutes, task, currentPriority, retryCount }`.

Two other entry points into this same file: `PollingProcessor` calls `PollingProducer.enqueueFollowUpTasks(job.data, result.tasks)` when a task's result includes more work, and calls `PollingProducer.enqueueRetryTask(job.data, delayMs, reason)` when a failure should be retried instead of thrown. Both reuse `generateJobId` the same way `createInitialPollTask` does.

Separately, `PollingProducer.onModuleInit()` (runs once at boot) attaches listeners directly to the Bull `Queue` for `'error'`, `'failed'`, `'stalled'`, and `'duplicated'` events - the `'duplicated'` handler is the self-heal for the stuck-job-id incident described in the story above, and it calls the same `cleanFinishedJobs()` method the scheduler's cron calls.

### 4. Running the task - `polling.processor.ts`

`PollingProcessor.handleTask(job: Job)` is the single `@Process({ name: 'run-integration-task', concurrency: 10 })` handler for the whole queue. It:

1. Builds a `UserIntegrationContentLookup` (see `content-lookup.ts`) scoped to this `userIntegrationId`.
2. Calls `IntegrationLoaderService.getInstance(...)` to load and construct the actual integration plugin, passing that lookup's `exists`/`readStates` methods as callbacks.
3. Calls `integration.initialize()`, then `integration.runTask(task)` - this is the integration plugin's own code, outside this directory entirely.
4. On a result with output, calls `PollingService.saveOutput(userIntegrationId, integrationVersion, result.output)`.
5. On a result with follow-up tasks, calls `PollingProducer.enqueueFollowUpTasks(...)`.
6. If the task chain is done (output was found, or there are no follow-up tasks left), calls `PollingService.updateLastSyncAt(userIntegrationId, pollIntervalMinutes)`.
7. On a thrown error, decides between `PollingProducer.enqueueRetryTask(...)`, `UserIntegrationService.updateOne({ syncStatus: REAUTH_REQUIRED })`, or letting it become a real `TaskExecutionFailedError` (see `polling.error.ts`).
8. Always calls `integration.shutdown()` in a `finally` block.

### 5. Saving what was found - `polling.service.ts`

`PollingService.saveOutput(userIntegrationId, integrationVersion, outputs)` is called exactly once per `handleTask()` run. It looks up the parent `UserIntegration` once for the whole batch (not once per row - see `docs/docs/backend/data-storage/entity.md`), then for each output with a stable id: checks it against `UserIntegrationContentService.readLatestByExternalIds(...)`, and if it's new or changed, calls `UserIntegrationContentService.createOne(...)`, then `ElasticsearchContentService.indexOne(saved)`, then `EmbeddingIndexerService.indexOne(saved)` - the last two independently try/caught so neither can undo the Postgres write.

`PollingService.updateLastSyncAt(userIntegrationId, pollIntervalMinutes)` is the only place in this whole directory that writes `lastSyncAt`/`nextSyncAt`/`syncStatus`, which is what `PollingScheduler`'s `readManyPolling()` query reads back on the next cycle - closing the loop back to step 2.

### 6. Supporting files

- **`content-lookup.ts`** - `UserIntegrationContentLookup`, instantiated fresh per task inside `PollingProcessor.handleTask`. Its `exists`/`readStates` methods are what an integration plugin calls to check its own prior work, wrapping `UserIntegrationContentService.readMany`/`readLatestByExternalIds`.
- **`polling.error.ts`** - the typed errors thrown across this directory (`IntegrationNotFoundError`, `TaskExecutionFailedError`, `OutputSaveFailedError`, etc.), each wrapping the real underlying error.
- **`polling.log.ts`** - every log message string used across every file above, grouped by which file emits each group.
- **`polling.processor.spec.ts`** / **`polling.service.spec.ts`** - unit tests for `PollingProcessor.handleTask` and `PollingService.saveOutput`/`updateLastSyncAt` respectively, with every collaborator mocked.
