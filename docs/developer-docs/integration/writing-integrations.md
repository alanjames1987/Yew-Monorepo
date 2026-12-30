# Writing Integrations

## Introduction

### What Is an Integration?

An integration is a plugin that connects to an external source (Gmail, Google Calendar, a website, an FTP server, a Jellyfin library) and copies its content into Canknowpy. Each integration is a self-contained folder under `backend/src/integration/` that knows how to authenticate with the source, list what's there, and turn each item into a searchable record.

### How Integrations Work

Integrations use a task-based model where work is broken into small, independent tasks:

1. **Start Task** - The scheduler enqueues a `start` task when the user integration is due for a sync.
2. **Task Execution** - A worker runs the task through the integration's `runTask()`, which returns:
   - `output` - Records to save (or delete)
   - `tasks` - Follow-up tasks (the next page, one download per item, a subdirectory)
   - `syncState` - Optional keys to persist between syncs (a sync token)
3. **Recursive Processing** - Follow-up tasks are queued and run the same way until a branch returns no more tasks.

**Example: Gmail's First Sync**

```
1. start (priority 1)
   -> no stored historyId, so it runs getEmailList directly

2. getEmailList
   -> 50 message ids on this page, filtered against what Canknowpy already has
   -> returns N x downloadEmail + 1 x getEmailList (next page)

3. downloadEmail (one per new message)
   -> returns one output record each

4. Continues until there are no more pages, or 3 pages in a row had nothing new
```

## Getting Started

### Start From Hello World

`backend/src/integration/hello-world/src/main.ts` is the smallest working integration (about 300 lines, most of it logging). Copy it as your skeleton. For fuller examples read the real sources:

- `gmail/src/main.ts` - OAuth, pagination, history-based incremental sync, deletes
- `crawler/src/main.ts` - `getContentState()`, refresh modes, `checkAvailability()`, retryable errors
- `ftp/src/main.ts` - recursive traversal and delete detection with `getKnownExternalIds()`
- `jellyfin/src/main.ts` - external binaries (OCR), Etag-based skip, removed-item detection

### File Layout

```
backend/src/integration/gmail/
├── src/
│   ├── main.ts          # Integration class + integration() export
│   └── gmail.log.ts     # Log codes and messages used by main.ts
├── test/                # Jest specs for this integration
├── manifest.json        # Metadata, form fields, credential schema
├── icon.png             # Shown in the UI (loaded by the integration loader if present)
├── strings.json         # Display strings
├── package.json         # Tracks dependencies (installed from backend/package.json for now)
└── README.md
```

The integration loader (`backend/src/common/integration-loader/integration-loader.service.ts`) scans every folder in `backend/src/integration/`, loads `src/main.ts` (or `src/main.js` in a build), calls its exported `integration()` function, and registers the result under `manifest.domain`. There is no list to add your integration to. Restart the backend to pick up a new one.

### Step 1: Define Your Types

Every integration defines a task type union, a payload, a task, an output, and a result. The task union must include `'start'`.

```typescript
import { helloWorld } from 'hello-world-npm';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
} from '../../_base/main';

export type HelloWorldTaskType = 'start' | 'helloworld' | 'goodbye';

export class HelloWorldTaskPayload {
  sentence: string;

  constructor(config: HelloWorldTaskPayload) {
    this.sentence = config?.sentence || '';
  }
}

export class HelloWorldTask extends BaseTask {
  type: HelloWorldTaskType;
  payload: HelloWorldTaskPayload;

  constructor(type: HelloWorldTaskType, payload: HelloWorldTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

export class HelloWorldTaskOutput extends BaseTaskOutput {
  id: string;
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    content: BaseContent;
    timestamp: Date | null;
    searchableText: string;
  }) {
    super(config);
    this.id = config.id;
    this.content = config.content;
    this.timestamp = config.timestamp;
    this.searchableText = config.searchableText;
  }
}

export class HelloWorldTaskResult extends BaseTaskResult {
  output: HelloWorldTaskOutput[];
  tasks?: HelloWorldTask[];

  constructor(config?: HelloWorldTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

export class HelloWorldAuthCredentials extends BaseAuthCredentials {}
```

If your integration supports deletes, make `content`, `timestamp` and `searchableText` optional in the output constructor and add `deleted?: boolean`, the way `GmailTaskOutput` does.

### Step 2: Create Your Integration Class

`BaseIntegration` has two abstract methods, `validateAuthentication()` and `runTask()`, plus the abstract `toContent()`. `initialize()` and `shutdown()` are optional overrides.

```typescript
export class HelloWorldIntegration extends BaseIntegration {
  constructor(
    credentials: HelloWorldAuthCredentials,
    contentExists?: any,
    credentialService?: any,
    userIntegrationId?: string,
    logger?: any,
    contentStateReader?: any,
    manifest?: any,
    knownExternalIdsReader?: any,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      manifest,
      knownExternalIdsReader,
    );
  }

  public async validateAuthentication(): Promise<boolean> {
    return true;
  }

  public async runTask(task: HelloWorldTask): Promise<HelloWorldTaskResult> {
    const output: HelloWorldTaskOutput[] = [];
    const tasks: HelloWorldTask[] = [];

    if (task.type === 'start') {
      const message = helloWorld();
      const content = this.toContent({ message, type: 'greeting' });

      output.push(
        new HelloWorldTaskOutput({
          code: 200,
          id: `hello-${Date.now()}`,
          timestamp: new Date(),
          content,
          searchableText: this.toSearchableText(content),
        }),
      );

      tasks.push(new HelloWorldTask('goodbye', { sentence: message }));
    }

    return new HelloWorldTaskResult({ output, tasks });
  }

  public toContent(raw: { message: string; type: string }): BaseContent {
    return {
      title: raw.type === 'farewell' ? 'Goodbye message' : 'Hello World greeting',
      body: raw.message || '',
      source: '',
      metadata: { type: raw.type },
      identities: [],
    };
  }
}
```

This is trimmed from `hello-world/src/main.ts` (logging removed). Hello World builds its `id` from `Date.now()` because it has no source to take an id from, so it saves a new row on every run. A real integration must use the source's own stable id (see Output Format below).

The loader always calls the constructor with these 8 positional arguments (`integration-loader.service.ts`, `getInstance()`), so keep the same order. Pass `knownExternalIdsReader` through to `super()` if you use `getKnownExternalIds()`; most existing integrations stop at `manifest`.

A fresh instance is created for every task, `initialize()` runs before `runTask()`, and `shutdown()` runs afterward on every path (success, retry or failure). Close any connection you opened in `shutdown()`.

### Step 3: Register Your Integration

At the end of `main.ts`:

```typescript
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: HelloWorldIntegration,
  };
};
```

### Step 4: Create manifest.json

A real manifest (`crawler/manifest.json`, trimmed):

```json
{
  "manifest": "1.0.0",
  "domain": "crawler",
  "name": "Crawler",
  "version": "1.0.0",
  "description": "Static HTML crawler that traverses same-host links from a seed URL.",
  "author": "Alan James",
  "authType": "credentials",
  "display": "external",
  "controlFlow": [
    {
      "type": "url",
      "name": "seedUrl",
      "label": "Seed URL",
      "placeholder": "https://example.com",
      "required": true
    },
    {
      "type": "text",
      "name": "maxDepth",
      "label": "Max Crawl Depth",
      "placeholder": "2",
      "helpText": "Optional. Enter a number from 0 to 10. Defaults to 2.",
      "required": false
    }
  ],
  "credentials": {
    "seedUrl": { "type": "string", "required": true, "description": "Seed URL for crawler start" },
    "maxDepth": { "type": "number", "required": false, "description": "Maximum link depth to crawl" }
  }
}
```

#### Manifest Field Reference

| Field | Required | What It Does |
|---|---|---|
| `manifest` | yes | Manifest format version, currently `"1.0.0"` |
| `domain` | yes | Unique id for the integration. Used in URLs, `user_integration.integration_domain`, and as the loader key |
| `name`, `description`, `author` | yes | Shown in the UI and on the website's Integrations page. Write `description` as what it indexes, in plain words and without a closing period, such as "Issues and comments in your Jira projects" |
| `category` | yes | One of `email`, `calendar`, `files`, `issues`, `chat`, `notes`, `support`, `media`, `web` or `testing`. The website groups and filters integrations by it, and leaves out `testing` |
| `keywords` | no | Lowercase words the integration search also matches, in the app and on the website: the vendor (`"atlassian"` for Jira, Confluence and Trello, `"google"`), other names for it (`"bug tracker"`, `"team chat"`), and compatible products (`"minio"` for S3, `"truenas"` for SMB). No need to repeat the name or description, which are searched already |
| `version` | yes | Stamped onto every saved content row as `integrationVersion`, so a later migration can target rows by (domain, version) |
| `authType` | no | `"oauth"` (needs an externally reachable redirect URL) or `"credentials"` (the default, works offline). Set it accurately so offline installs behave correctly |
| `notice` | no | `{ "title", "message" }` shown as a yellow note when someone adds or views the integration, e.g. Hello World's "For testing only". It doesn't stop anyone adding it |
| `hidden` | no | `true` leaves it out of the integration list and its search (and so off the website), so nobody new adds it. It still loads and syncs, and the list still returns it when asked for its domain (`inDomains`), so people who added it before still see it. Immich is hidden this way |
| `edition` | no | `"community"` (the default) or `"enterprise"`, for integrations meant for companies, such as Slack. Returned by the integration API as a label only; it doesn't hide or block anything |
| `display` | no | How a search result opens. `"external"` (the default) links to `content.source`. `"internal"` opens the content in Canknowpy's side panel, for sources with no browsable URL (FTP) |
| `controlFlow` | yes | Array of form fields for adding one user integration. The values are saved in `user_integration.credentials` |
| `configFlow` | no | Array of form fields for the per-user, per-domain integration config (for example Gmail's Google OAuth client id and secret). Saved in `integration_config` through `/v1/integration-config` and passed to the plugin as `__integrationConfig` |
| `credentials` | no | Schema for the credential keys. A `default` here is what `getCredentialWithManifestDefault(key)` falls back to when the user left the field empty |
| `config` | no | Schema for keys read from `user_integration.config` (`__config`). Only Google Calendar uses it (`maxFutureDays`). The UI doesn't render it |

#### controlFlow and configFlow Field Types

The frontend renders both arrays with `DynamicIntegrationForm.svelte`. Each field has `type`, `name`, `label`, and optionally `required`, `placeholder`, `helpText` and `default`.

| `type` | Renders As |
|---|---|
| `text` | Text input |
| `email` | Email input with validation |
| `url` | URL input with validation |
| `number` | Number input |
| `password` | Masked input |
| `boolean` | Switch (use `default` to set its initial state) |
| `link` | Button that opens `url`. `{{BACKEND_URL}}` in the URL is replaced with the backend's address. Takes `buttonText` and `openInNewTab`. Used for OAuth connect buttons |

Every value arrives as a string, including `number` fields. Parse it in your constructor.

## Core Concepts

### Output Format

Each record your integration returns is a `BaseTaskOutput`:

```typescript
{
  code: 200,                 // HTTP-style status, informational only (see below)
  id: 'msg-123',             // External id from the source, the idempotency key
  timestamp: Date,           // When the item was created in the source system
  content: BaseContent,      // The consistent content shape below
  searchableText: string,    // Text indexed for full-text search (required)
  deleted: true,             // Optional: this id was removed at the source
}
```

- **`id`** must be the source's own stable id (a message id, a URL, a file path). Only outputs with an `id` are saved, and a later output with the same `id` updates that row in place.
- **`timestamp`** is when the item was created at the source, not when it was downloaded.
- **`code`** is not read by the platform. An output with an `id` is saved whatever its `code` is.
- **`deleted: true`** marks the id as removed. Set `id` and leave out `content`, `timestamp` and `searchableText`.

### BaseContent

Every integration produces the same `content` shape (`_base/main.ts`):

```typescript
export interface BaseContent {
  title: string;        // Required. Every render path uses it
  body: string;         // Main text, plain text where possible
  source: string;       // URL, path or deep link back to the item
  metadata: Record<string, any>; // Everything integration-specific
  identities: Identity[];        // Exact-match people, see below
}
```

Build it in your `toContent(raw)` method, which is the one place per integration where source fields are mapped into `title`, `body` and `source`. Anything that doesn't fit goes in `metadata`.

`metadata` is stored but not indexed for search, and search results are never filtered or ranked on it. If a value must be searchable, put it in `body` or `searchableText`.

### Identities

`identities` holds exact-match values for the people on an item, each `{ value, role }` with `role` one of `'sender' | 'recipient' | 'organizer' | 'participant'`. Lowercase `value` yourself, because the search mapping applies no normalizer. One person can contribute two entries with the same role, one for the email address and one for the display name. Integrations with no people (crawler, FTP, Jellyfin) return `[]`. See Gmail's and Google Calendar's `toContent()` for examples.

### searchableText

`toSearchableText(content)` defaults to `title` and `body` joined by a space. Override it when you want extra searchable terms that aren't in `body`. Set `searchableText: this.toSearchableText(content)` on every non-delete output.

### Calling a Web API

`_base/http.ts` has an `ApiClient` for services that take a token or key. Give it a name, the server's address and the headers, and call `getJson(path, query)`:

```typescript
this.client = new ApiClient('Paperless-ngx', serverUrl, { Authorization: `Token ${token}` });
```

A failed request throws an `ApiError` with the fields the poller reads, so it retries what's worth retrying and marks a refused login as `reauth_required`. For OAuth, `OAuthClient` does the same and refreshes tokens. See [Integration OAuth Standards](./oauth.md#shared-code).

For HTML, such as an article or a wiki page, use `htmlToText(html)` from `src/common/html-text/html-to-text.ts`. It keeps paragraphs, lists and tables readable, and drops the markup.

### File Servers

A source that holds files in directories (FTP, a network share) extends `FileServerIntegration` from `_base/file-server.ts` instead of `BaseIntegration`. It already has the tasks, delete detection, refresh modes, size and depth limits and text reading. Your class only adds:

- `listEntries(path)`: everything in one directory. It must throw if the listing failed or is incomplete, because a file that isn't listed is removed from search.
- `downloadFile(directory, filename, maxBytes)`: the file's bytes, or `null` when it's too large.
- `sourceOf(path)`: optional, what a result shows as its location.

Throw `FileServerUnavailableError` when the server can't be reached or refuses the login, so the task fails and is retried. Copy the shared fields (`baseLocation`, `fileTypes`, `recursive`, `maxDepth`, `maxFileBytes`, `refreshMode`, `refreshIntervalMinutes`) from an existing manifest. `smb/src/main.ts` is the shortest example.

### Issue Trackers

A source with issues that belong to projects (GitHub, GitLab, Gitea, Jira) extends `IssueTrackerIntegration` from `_base/issue-tracker.ts`. It indexes each issue with its comments as one result, reads only changed issues after the first sync, and lists everything once a week to notice deleted ones. Your class adds `listProjects()`, `listIssues(project, page, since)` and `listComments(project, issue)`. List issues by creation date, so the pages don't shift when one is updated. A service that pages with a token returns `nextPageToken`, and gets it back as `pageToken`. Set `reference` when people call an issue something else than `project#number`, such as Jira's `APP-12`.

Jira and Confluence sign in through `atlassianClient()` in `_base/atlassian.ts`.

### Chat

A chat service with channels and threads extends `ChatIntegration` from `_base/chat.ts`. One thread, meaning a message and its replies, is one result. Your class adds `listChannels()`, `readChannel(channel, cursor, state)` and `readThreads(channel, ids)`; the base reads the `channels` and `includeDirectMessages` settings, queues the tasks and removes channels the user left. `changedThreadIds()` and `savedThreadIds()` help work out what changed.

### A Fork With the Same API

When a service is a fork that serves another integration's API, its integration extends that one instead of copying it, so it gets its own name, icon, domain and docs page. Forgejo Issues is the example: its folder has a `manifest.json`, an `icon.png` and a `src/main.ts` of a few lines whose class extends `GiteaIssuesIntegration` and passes its own manifest. It has no tests of its own, because the code is Gitea's. A fix only the fork needs goes in its class.

### Editions

A manifest can say `"edition": "enterprise"` for an integration meant for companies, such as Slack. The API returns it with each integration as `edition`, `community` when the manifest has none. For now it's only a label.

### Reading Files

An integration that downloads files gets their text from `extractFileText()` in `backend/src/common/file-text/`, whatever the source is. It reads PDF, `.docx`, `.xlsx`, `.pptx` and plain text:

```typescript
const extracted = await extractFileText({ bytes, filename, mimeType, maxBytes });
```

A file it can't read is a normal result, `{ ok: false, reason }`, not an exception. The reasons are `encrypted`, `no-text` (usually a scan), `too-large`, `unsupported` and `corrupt`. Save the item anyway with an empty `body` and the reason in `metadata`, as FTP does: it stays findable by name, and isn't downloaded again on every sync.

Text is cut at 900,000 characters, and `truncated` says when that happened. OpenSearch can't highlight a field over 1,000,000 characters, so don't raise it.

Use `isReadableFilename()` to decide what to download. To add a format, write a parser function and add it to `DOCUMENT_PARSERS` and `DOCUMENT_MIME_TYPES`.

### Database Storage

Saved outputs go to the `user_integration_content` table (`backend/src/v1/user-integration-content/entities/user-integration-content.entity.ts`):

| Column | Value |
|---|---|
| `id` | Generated uuid |
| `user_id`, `user_integration_id`, `integration_domain` | Set by the platform |
| `integration_version` | `manifest.version` |
| `external_id` | Your output's `id` |
| `external_timestamp` | Your output's `timestamp` |
| `content` | Your output's `content` (jsonb) |
| `searchable_text` | Your output's `searchableText` |
| `content_size` | Calculated by the platform |
| `created_at`, `updated_at`, `deleted_at` | Managed by the platform. Deletes are soft deletes |

A unique partial index on (`user_integration_id`, `external_id`) for rows that aren't deleted prevents duplicate rows. Each saved row is also indexed into OpenSearch and the embedding chunks.

### Reserved Credential Keys

Your constructor's `credentials` argument holds the user integration's saved credentials (the `controlFlow` values, plus tokens for OAuth) and four reserved keys added by `PollingProcessor`:

| Key | Contents |
|---|---|
| `__config` | `user_integration.config` |
| `__syncState` | `user_integration.sync_state` as of when this sync's `start` task was enqueued |
| `__integrationConfig` | The user's `integration_config` for this domain (the `configFlow` values), read fresh for every task |
| `__forceRefetch` | `true` for every task in a user-triggered re-sync, otherwise `false`. Read it through `this.forceRefetch` |

Read these in the constructor and keep them in fields. Gmail and Google Calendar replace `this.credentials` when they refresh an OAuth token, which drops the reserved keys.

### Task Lifecycle

```
1. PollingScheduler (every minute) finds user integrations that are due
   -> PollingProducer enqueues a 'start' task on Hatchet (priority 1)

2. An integration worker picks up the task
   -> IntegrationLoaderService.getInstance(...) builds a fresh instance
   -> initialize(), then runTask(task)

3. The worker sends the result to the backend (ResultSubmitter)
   -> normally as an ingest-integration-result Hatchet task, or straight
      over the internal worker API when the result is too large

4. The backend's TaskResultService.applyResult() runs, in order:
   a. PollingService.saveOutput() -> ContentReconciliationService
   b. PollingService.updateSyncState() (if the result had syncState)
   c. PollingProducer.enqueueFollowUpTasks() (priority +1, capped at 10)
   d. updateLastSyncAt() if the task produced output or had no follow-ups

5. The worker calls shutdown() on every path
```

The worker never touches the database. Content lookups (`contentExists`, `getContentState`, `getKnownExternalIds`) go through `BackendClient` to the backend's internal worker API, in batches.

### Scheduling

A user integration is due when its `lastSyncAt` is empty or older than its `pollIntervalMinutes` (default 15, set on the integration's Sync Settings tab). `PollingScheduler.checkForDuePolls()` runs every minute and enqueues a `start` task for each due integration with credentials. There is one interval per user integration. If your source has a cheap incremental API, use it from `start` (see Gmail and Google Calendar) instead of expecting a separate, more frequent schedule.

### Which Worker Runs a Task

Every task is labelled with its integration domain. A worker only takes tasks for the domains it runs: every loaded integration, or only the ones listed in `WORKER_INTEGRATIONS` when that's set. Use this when an integration needs network access that only some workers have (Jellyfin on the home LAN, for example). A task that reaches the wrong worker is put back on the queue with its label.

### Errors and Retries

When `runTask()` fails, throw. Don't return an error record with an `id`, because the platform saves any output that has an `id` as real content.

`PollingProcessor` decides what a thrown error means:

- **Retryable** (`error.retryable = true`, HTTP 429/503/504, `ETIMEDOUT`/`ECONNRESET`/`ENOTFOUND`/`EAI_AGAIN`, or a message containing "timeout", "connection reset" or "temporary failure"): re-enqueued with exponential backoff (up to 60 seconds, honoring `Retry-After`), up to 5 retries.
- **Needs reauth** (`invalid_grant`, "Token has been expired or revoked", or a 401): the user integration's `syncStatus` is set to `reauth_required`.
- **Anything else**: the task fails.

If one item in a batch fails and you want the rest to save, leave that item out of `output` (log it) rather than emitting a record for it. The Gmail integration currently returns a `code: 500` record with the message id when a download fails, which saves an "Error" row. That is a known bug; don't copy it.

The crawler shows the retryable pattern:

```typescript
const error: any = new Error(
  `Crawler got status ${statusCode} for ${currentUrl}; retrying through a new proxy identity`,
);
error.status = statusCode;
error.retryable = true;
throw error;
```

## Avoiding Repeat Work

The platform already prevents duplicate rows and skips writes when nothing changed (see [Idempotency](./idempotency.md)). These helpers let your integration skip the API calls and downloads too.

### contentExists

`this.contentExists(externalIds)` returns the subset of ids Canknowpy already has. Gmail uses it to create download tasks only for new messages:

```typescript
const messageIds = messages.map((m) => {
  return m.id!;
});

const existingIds = this.forceRefetch
  ? new Set<string>()
  : await this.contentExists(messageIds);

const newMessages = messages.filter((m) => {
  return !existingIds.has(m.id!);
});
```

### getContentState

`this.getContentState(externalIds)` returns a `Map<string, ContentState>` with each known id's `externalTimestamp`, `createdAt`, and optionally `content` and `searchableText`. Use it when "already have it" isn't enough and you need to know how old your copy is. Crawler and FTP use it for their `refreshMode` (`new_only`, `stale_only` with `refreshIntervalMinutes`, `always`). Jellyfin compares a stored Etag.

### getKnownExternalIds

`this.getKnownExternalIds(prefix)` returns every non-deleted id for this user integration that starts with `prefix`. Use it when you can list a whole namespace and want to emit `deleted: true` for ids that are gone. FTP lists a directory and compares it with the known ids under that directory's path. Jellyfin uses the `jellyfin:<itemId>:` prefix. Your constructor must pass `knownExternalIdsReader` to `super()` for this to return anything.

### forceRefetch

`this.forceRefetch` is `true` for every task of a re-sync the user triggered (`POST /v1/user-integration/resync/:userIntegrationId`). When it's set, ignore your skip logic and pull from the source again. It is never saved to `sync_state`, so the next normal poll goes back to skipping.

### Early Stop

Gmail stops paginating after 3 pages in a row with nothing new, by carrying a counter in the task payload:

```typescript
const { pageToken, consecutiveEmptyPages = 0 } = task.payload;
const MAX_EMPTY_PAGES = 3;
if (consecutiveEmptyPages >= MAX_EMPTY_PAGES) {
  return new GmailTaskResult({ output: [], tasks: [] });
}

// ... fetch the page, filter with contentExists ...

const nextEmptyPageCount =
  newMessages.length > 0 ? 0 : consecutiveEmptyPages + 1;
```

### Priority

Follow-up tasks get gradually lower priority so new content isn't stuck behind a long backfill (lower number runs first):

- **1** - `start` tasks
- **2** - Tasks created by `start`
- **3, 4, ...** - Each generation after that
- **10** - The cap

When handling `start`, begin with the most recent content so it reaches the front of the queue.

## Deletes and Incremental Sync

### Emitting Deletes

Return an output with `id` and `deleted: true`. `ContentReconciliationService` (`backend/src/integration/_polling/content-reconciliation.service.ts`) soft-deletes the existing row, if there is one, and removes it from OpenSearch and the embedding chunks. A delete for an id Canknowpy never had does nothing. There is no other method to implement.

### syncState

Return `syncState` on a task result to save keys into `user_integration.sync_state`. They come back next sync as `credentials.__syncState`.

- The new keys are shallow-merged into the stored value. Set a key to `null` to clear it.
- The merge runs only after that result's `output` is saved, so a token never moves past content that wasn't saved. Return the new token from the **last** page of a paginated run.

**Gmail** (`gmail/src/main.ts`): `start` checks `syncState.historyId`. With one (and no `forceRefetch`), it runs `checkChanges`, which calls `users.history.list`. `messagesDeleted`, and `labelsAdded` with `TRASH` or `SPAM`, become `deleted: true` outputs; other changed messages are downloaded again. Without one, it walks the mailbox with `getEmailList` and saves the current `historyId`. A 404 (expired history id) clears `historyId` so the next sync is a full walk.

**Google Calendar** (`google-calendar/src/main.ts`): the same idea with `syncToken`. Cancelled events (`status: 'cancelled'`) arrive in the same `listChanges` response and become deletes. A 410 (expired token) falls back to a full `listEvents`.

## Declaring What the Integration Needs

Most integrations only need their own credentials. If yours also needs something outside Canknowpy, such as a service running in its own container (the Crawler needs a headless browser), add a static `checkAvailability()` to the class. It returns an `IntegrationAvailability` (from `_base/main.ts`):

```typescript
static async checkAvailability(): Promise<IntegrationAvailability> {
  if (!MY_SERVICE_URL) {
    return {
      available: false,
      title: "The My Service add-on isn't installed",
      message: "What the user can't do until it's installed.",
      docsUrl: 'https://docs.canknowpy.com/homelab/add-ons/my-service',
    };
  }

  return { available: true };
}
```

The backend includes the result as `availability` on every integration it returns (`GET /v1/integration` and `GET /v1/integration/:domain`). When `available` is false, the frontend shows `title`, `message` and a link to `docsUrl` in the add dialog and on the integration's page. You don't add any frontend code.

- Leave the method out if the integration can always run.
- The check runs on every integration list request, so keep it cheap. To probe a service, use `probeService()` from `common/service-status/service-probe.ts`, which times out after 2 seconds and caches the answer for 30.
- A check that throws counts as available, so a bug in a check can't show a false warning.

See `crawler/src/availability.ts` for a full example.

## Reference

### Existing Integrations

| Domain | Task Types | externalId | Delete Detection |
|---|---|---|---|
| `hello-world` | `start`, `helloworld`, `goodbye` | `hello-<timestamp>`, `goodbye-<timestamp>` | None |
| `crawler` | `start`, `crawlPage` | Normalized canonical URL (same host as the seed only) | A known page that now returns 404 |
| `dropbox` | `start`, `listDirectory`, `downloadFile` | Full path in the Dropbox | Same as `ftp` |
| `ftp` | `start`, `listDirectory`, `downloadFile` | Full remote file path | Known ids under a listed directory whose file or subdirectory is no longer in the listing (`getKnownExternalIds`) |
| `asana` | `start`, `listIssues`, `removeMissingIssues` | `asana:<projectGid>#<taskGid>` | Same as `jira` |
| `caldav` | `start`, `listEvents`, `readEvents` | `caldav:<event path>` | Same as `nextcloud-calendar-password`, whose sync it shares (`_base/caldav-calendar.ts`) |
| `confluence` | `start`, `listPages`, `readPages`, `removeMissingPages` | `confluence:<spaceId>:<pages\|blogposts>:<id>` | Ids listed again after each sync, and spaces no longer listed |
| `gitea-issues`, `forgejo-issues`, `github-issues`, `gitlab-issues`, `jira` | `start`, `listIssues`, `removeMissingIssues` | `<domain>:<project>#<number>` | A full listing once a week, and projects no longer listed |
| `gmail` | `start`, `getEmailList`, `downloadEmail`, `checkChanges` | Gmail message id | History API: `messagesDeleted`, or `TRASH`/`SPAM` label added |
| `google-calendar` | `start`, `listEvents`, `listChanges`, `extendWindow` | `primary:<eventId>` | Cancelled events in the sync-token changes |
| `google-drive` | `start`, `listFiles`, `listChanges`, `removeMissingFiles`, `downloadFile` | `google-drive:<driveId or my-drive>:<fileId>` | Removed or trashed files in the changes feed, and a full listing once a day |
| `imap` | `start`, `listFolder`, `readMessages` | `imap:<folder>:<UIDVALIDITY>:<UID>` | Known ids of a folder missing from its `UID SEARCH ALL` (a new `UIDVALIDITY` makes them all missing); every message of a folder no longer listed |
| `immich` | `start`, `listAssets` | `immich:<assetId>` | Known ids that weren't listed with a caption on any page, carried in the task payload |
| `jellyfin` | `start`, `listItems`, `downloadSubtitle`, `describeSubtitle`, `detectRemovedItems` | `jellyfin:<itemId>:<mediaSourceId>:<streamIndex>` (subtitles), `jellyfin:<itemId>:info` (description-only) | Removed subtitle streams and description-only records per item, and removed items (skipped if more than 10% of known items would go at once) |
| `microsoft-teams` | `start`, `readChannel` | `microsoft-teams:<team>\|<channel>:<postId>`, `microsoft-teams:chat\|<chat>:<day>` | Threads and chat days missing from a channel's full read |
| `nextcloud-calendar-password` | `start`, `listEvents`, `readEvents` | `nextcloud-calendar:<event path>` | Known events missing from their calendar's etag listing; every event of a calendar no longer listed |
| `nextcloud-notes-password` | `start`, `readNotes` | `nextcloud-notes:<noteId>` | Known notes missing from the list, and notes that answer 404 |
| `nextcloud-talk-password` | `start`, `syncRoom` | `nextcloud-talk:<token>:<messageId>` | `message_deleted` and `history_cleared` system messages, and every message of a conversation that's no longer indexed |
| `mattermost`, `slack` | `start`, `readChannel`, `readThreads` | `<domain>:<channelId>:<threadId>` | Mattermost lists changes since a time. Slack rereads 30 days, everything weekly, and removes saved threads missing from a page |
| `notion` | `start`, `readPages` | `notion:<pageId>` | Known pages missing from the search for shared pages, and pages that answer 404 |
| `outlook` | `start`, `listMessages` | `outlook:<folderId>:<messageId>` | Graph delta queries report deleted messages; every message of a folder no longer listed |
| `outlook-calendar` | `start`, `listEvents` | `outlook-calendar:<eventId>` | Graph `calendarView` delta reports deleted events; cancelled meetings are deleted too |
| `paperless-ngx` | `start`, `readDocuments` | `paperless-ngx:<documentId>` | Known ids missing from the full list, each confirmed by id |
| `rss` | `start`, `readFeed` | `rss:<feedHash>:<articleHash>` | Feeds taken off the list. Articles that leave a feed stay |
| `s3` | `start`, `listDirectory`, `downloadFile` | Full key, with a leading slash | Same as `ftp` |
| `smb` | `start`, `listDirectory`, `downloadFile` | Full path inside the share | Same as `ftp` |
| `trello` | `start`, `syncBoard` | `trello:<boardId>:<cardId>` | Known cards missing from a board's open cards, and every card of a board that's no longer indexed |
| `zendesk` | `start`, `listIssues`, `removeMissingIssues` | `zendesk:tickets#<id>` | Same as `jira`; tickets the export marks deleted are left out of the listing |

Integration-specific notes:

- **Crawler** renders every page through the headless browser add-on (`HEADLESS_CRAWLER_URL`). On a status listed in `HEADLESS_CRAWLER_ROTATE_ON_STATUS` it asks the Tor proxy for a new identity and throws a retryable error.
- **FTP** has manifest-only credentials not shown in the form: `maxDepth` (8), `maxFileBytes` (25 MB) and `secure` (FTPS, off). Files are filtered by extension: the user's `fileTypes` list, or every type `extractFileText()` reads when it's empty (see [Reading Files](#reading-files)). `display` is `internal`.
- **Google Calendar** reads the primary calendar, expands recurring events into single occurrences (`singleEvents: true`), includes every past event, and indexes up to `maxFutureDays` ahead (default 180, from `user_integration.config`). Sync tokens can't carry `timeMax`, so `extendWindow` picks up events as the window moves forward.
- **Jellyfin** OCRs image subtitles (DVDSUB, PGS) with `ffmpeg`, `mkvextract` and `subtile-ocr`, which must be in the worker's container image. `ocrThreads` caps the CPU per job.
- **Nextcloud Talk - Password** reads each conversation forward from the last message id saved in `sync_state` key `room:<token>` (`lookIntoFuture=1`, `timeout=0`), so the first sync from id 0 is the backfill and later ones read only what's new. It stops after 10 pages of 200 and queues a follow-up `syncRoom`. Edits and deletes arrive as new system messages pointing at the original. Every request passes `setReadMarker=0`, `markNotificationsAsRead=0` and `noStatusUpdate=1`, so syncing never changes read state or the user's online status.
- **Google Drive** keeps a change token per drive in `sync_state` key `drive:<drive>`. The changes feed doesn't mention files inside a folder that was trashed or shared, so every file is also listed again once a day.
- **Network Share (SMB)** runs Samba's `smbclient`, which must be in the worker's container image (`checkAvailability()` reports when it isn't). Each call runs one command, because `smbclient` carries on after a failed one and could then list the wrong directory.
- **Trello** reads a whole board per `syncBoard` (lists, cards with checklists, members and attachments, then comments, which Trello won't return inline for a whole board). `start` compares each board's `dateLastActivity` with `sync_state` key `board:<boardId>` and skips quiet boards, but reads every board at least once a day. The key and token go in an `Authorization: OAuth ...` header, never the URL.

### Checklist

- [ ] Task type union includes `'start'`, and `runTask()` handles it
- [ ] Constructor takes the 8 standard arguments and passes them to `super()`
- [ ] Reserved keys (`__config`, `__syncState`, `__integrationConfig`) read in the constructor
- [ ] `validateAuthentication()` and `runTask()` implemented
- [ ] `toContent()` maps source data to `BaseContent`, with lowercased `identities`
- [ ] Every non-delete output has a stable `id`, `content`, `timestamp` and `searchableText`
- [ ] Failures throw (set `error.retryable = true` when a retry makes sense), never return a record with an `id`
- [ ] Skip logic uses `contentExists` or `getContentState`, and honors `this.forceRefetch`
- [ ] Pagination and traversal return follow-up tasks
- [ ] `manifest.json` has `manifest`, `domain`, `version`, `authType`, `display`, `controlFlow` and `credentials`
- [ ] `integration()` exported from `src/main.ts`
- [ ] (Optional) Deletes via `deleted: true`, incremental sync via `syncState`, `checkAvailability()` for outside dependencies

### Next Steps

1. **Restart the backend** - The loader picks up the new folder on boot. Check the log for the integration's "loaded successfully" line.
2. **Create a user integration** - Add it from Browse Integrations, or use the backend CLI.
3. **Watch it run** - The Tasks page and the backend log show each task. Check `user_integration_content` for saved rows.

### Troubleshooting

**My integration isn't picked up**
- Check that `src/main.ts` exists and exports an `integration` function
- Check that the function returns both `manifest` and `Integration`
- Restart the backend and look for loader warnings

**Tasks aren't spawning**
- Check that you return `tasks` in the result
- Check that each task's `type` is one your `runTask()` handles (unknown types return nothing)

**Content isn't saving**
- Check that every output has an `id`; outputs without one are dropped
- Check that `content` has `title`, `body`, `source`, `metadata` and `identities`. Missing fields are filled in with a warning in the log
- Check that `timestamp` is a `Date` or `null`

**Rows are duplicated or never update**
- Check that `id` is the source's stable id, not a generated one
- A row is only rewritten when `content`, `searchableText` or `timestamp` changed
