# Writing Integrations

## Introduction

### What is an Integration?

An integration is a plugin that connects to an external service (Gmail, Google Calendar, your own websites via a crawler, FTP servers, etc.) and fetches content into your system. Each integration is a self-contained module that knows how to authenticate with the service and retrieve data.

### How Integrations Work

Integrations use a **task-based architecture** where work is broken into small, independent tasks:

1. **Initial Task** - The polling system creates an initial task (e.g., "get email list")
2. **Task Execution** - The integration runs the task and returns two things:
   - `output` - Data to save to the database
   - `tasks` - New tasks to run (for pagination, downloading files, etc.)
3. **Recursive Processing** - New tasks are queued and processed, spawning more tasks until done

**Example: Gmail Flow**

```
1. Task: start (priority 1)
   → Delegates to: getEmailList

2. Task: getEmailList
   → Returns: 50 email IDs + "next page" task
   → Creates: 50 x downloadEmail + 1 x getEmailList (next page)

3. Tasks: 50 x downloadEmail (priority 2) + 1 x getEmailList (priority 2)
   → Each downloadEmail returns: email content
   → getEmailList returns: 50 more email IDs + "next page" task

4. Process continues until no more pages
```

## Getting Started

### Integration File Structure

```
backend/src/integration/gmail/
├── src/
│   └── main.ts           # Integration code
├── manifest.json         # Integration metadata
└── package.json          # Dependencies (tracked but not used yet)
```

### Step 1: Define Your Types

Every integration needs these types:

**IMPORTANT:** All integrations must support a `'start'` task type. This is used by the polling system to initiate fresh syncs every minute with high priority tasks.

```typescript
// Task types - what operations can your integration perform?
// IMPORTANT: Always include 'start' as the first task type
export type GmailTaskType = 'start' | 'getEmailList' | 'downloadEmail';

// Task payload - data needed to run a task
export class GmailTaskPayload {
  emailId?: string | null;      // For downloadEmail task
  pageToken?: string | null;    // For pagination

  constructor(config: GmailTaskPayload) {
    this.emailId = config.emailId;
    this.pageToken = config.pageToken;
  }
}

// Task - combines type + payload
export class GmailTask extends BaseTask {
  type: GmailTaskType;
  payload: GmailTaskPayload;

  constructor(type: GmailTaskType, payload: GmailTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

// Task output - data to save to database
export class GmailTaskOutput extends BaseTaskOutput {}

// Task result - what runTask() returns
export class GmailTaskResult extends BaseTaskResult {
  output: GmailTaskOutput[];
  tasks?: GmailTask[];

  constructor(config?: GmailTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

// Credentials - authentication data
export class GmailAuthCredentials extends BaseAuthCredentials {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;

  constructor(credentials: GmailAuthCredentials) {
    super();
    const { clientId, clientSecret, accessToken, refreshToken } = credentials;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }
}
```

### Step 2: Create Your Integration Class

```typescript
import { google, gmail_v1 } from 'googleapis';
import {
  BaseIntegration,
  BaseTask,
  BaseTaskResult,
} from '../../_base/main';

export class GmailIntegration extends BaseIntegration {
  private oAuth2Client: any;
  private gmailClient: gmail_v1.Gmail;

  constructor(credentials: GmailAuthCredentials) {
    super(credentials);

    // Set up your API client
    this.oAuth2Client = new google.auth.OAuth2(
      this.getCredential('clientId') as string,
      this.getCredential('clientSecret') as string,
    );

    this.gmailClient = google.gmail({
      version: 'v1',
      auth: this.oAuth2Client,
    });
  }

  // Initialize connection (called once per task)
  public async initialize(): Promise<void> {
    const credentials: any = {
      refresh_token: this.getCredential('refreshToken') as string,
    };
    this.oAuth2Client.setCredentials(credentials);
  }

  // Validate credentials
  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();
      await this.gmailClient.users.labels.list({ userId: 'me' });
      return true;
    } catch (err) {
      return false;
    }
  }

  // Main task runner - routes to appropriate handler
  public async runTask(task: GmailTask): Promise<GmailTaskResult> {
    if (task.type === 'start') {
      // Handle the "start" task - this is called every minute by the polling system
      // For Gmail, we delegate to getEmailList with no pageToken to start from most recent
      return await this.handleGetEmailList(
        new GmailTask('getEmailList', new GmailTaskPayload({ pageToken: null }))
      );
    } else if (task.type === 'getEmailList') {
      return await this.handleGetEmailList(task);
    } else if (task.type === 'downloadEmail') {
      return await this.handleDownloadEmail(task);
    }

    // Unknown task type
    return new GmailTaskResult({ output: [], tasks: [] });
  }

  // Clean up (called after task completes)
  public async shutdown(): Promise<void> {
    if (this.oAuth2Client) {
      this.oAuth2Client.setCredentials({});
    }
  }
}
```

### Step 3: Implement Task Handlers

**Task Handler Pattern:**
- Each task type gets its own handler method
- Handlers return output (data to save) and tasks (work to do)

```typescript
// Handler for listing emails
private async handleGetEmailList(task: GmailTask): Promise<GmailTaskResult> {
  const output: GmailOutput[] = [];
  const tasks: GmailTask[] = [];
  const { pageToken } = task.payload;

  try {
    // Call the API
    const response = await this.gmailClient.users.messages.list({
      userId: 'me',
      maxResults: 50,
      pageToken: pageToken || undefined,
    });

    const messages = response.data.messages || [];

    // Create a download task for each email
    for (const message of messages) {
      tasks.push(
        new GmailTask('downloadEmail', new GmailTaskPayload({
          emailId: message.id,
          pageToken: null,
        }))
      );
    }

    // If there are more pages, create a task to fetch the next page
    if (response.data.nextPageToken) {
      tasks.push(
        new GmailTask('getEmailList', new GmailTaskPayload({
          emailId: null,
          pageToken: response.data.nextPageToken,
        }))
      );
    }
  } catch (error) {
    console.error('Error fetching email list:', error);
  }

  return new GmailTaskResult({ output, tasks });
}

// Handler for downloading a single email
private async handleDownloadEmail(task: GmailTask): Promise<GmailTaskResult> {
  const output: GmailOutput[] = [];
  const tasks: GmailTask[] = [];
  const { emailId } = task.payload;

  try {
    // Fetch the full email
    const response = await this.gmailClient.users.messages.get({
      userId: 'me',
      id: emailId!,
      format: 'full',
    });

    // Extract relevant data
    const subject = this.extractSubject(response.data);
    const from = this.extractFrom(response.data);
    // ... extract other fields ...

    // Create output in the required format
    output.push({
      code: 200,
      id: emailId!,
      timestamp: new Date(parseInt(response.data.internalDate)),
      content: {
        subject: subject || '(No Subject)',
        from,
        to,
        cc,
        body: this.extractBody(response.data),
        threadId: response.data.threadId || '',
        labelIds: response.data.labelIds || [],
        hasAttachments: attachments.length > 0,
        attachmentCount: attachments.length,
      },
    });
  } catch (error) {
    console.error(`Error downloading email ${emailId}:`, error);
    // Return error output
    output.push({
      code: 500,
      id: emailId!,
      timestamp: null,
      content: { subject: 'Error', body: 'Failed to download email' },
    });
  }

  return new GmailTaskResult({ output, tasks });
}
```

### Step 4: Register Your Integration

At the end of your `main.ts` file:

```typescript
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: GmailIntegration,
  };
};
```

### Step 5: Create manifest.json

```json
{
  "domain": "gmail",
  "name": "Gmail",
  "version": "1.0.0",
  "description": "Gmail email integration",
  "author": "Your Name",
  "authType": "oauth",
  "controlFlow": {
    // TBD: this is for a future UI layer to setup your integration
  }
}
```

**`authType`** declares how the integration authenticates:

- `"oauth"` - Requires an externally reachable redirect URL (Gmail-style
  OAuth flow).
- `"credentials"` (default when omitted) - Authenticates with
  user-supplied credentials only (host/username/password, API key, seed
  URL, etc.) and works fully offline. Crawler, FTP, and Hello World use
  this.

Set `authType` accurately on every new integration so it behaves correctly
in offline deployments.

## Core Concepts

### Output Format

When your integration returns output, it must follow this structure:

```typescript
{
  code: 200,              // HTTP-style status (200 = success, 500 = error)
  id: 'msg-123',          // External ID - used for idempotency (prevents duplicates)
  content: { ... },       // Integration-specific JSON structure
  timestamp: Date,        // External timestamp - when this item was created in the source system
}
```

**Important Fields:**

- **`code`** - HTTP-style status code (200 = success, 500 = error)
- **`id`** - Must be the unique ID from the external system. This prevents the same item from being downloaded twice.
- **`timestamp`** - Should be when the item was created in the external system (not when you downloaded it).
- **`content`** - Your integration defines the structure. This is where all your integration-specific data goes.

**Example for Gmail:**
```typescript
{
  code: 200,
  id: 'msg-abc123',
  timestamp: new Date('2025-11-09T10:30:00Z'),
  content: {
    subject: 'Meeting Tomorrow',
    from: 'alice@example.com',
    to: 'bob@example.com',
    cc: 'charlie@example.com',
    body: 'Let\'s meet at 2pm...',
    threadId: 'thread-xyz',
    labelIds: ['INBOX', 'IMPORTANT'],
    hasAttachments: true,
    attachmentCount: 2,
  }
}
```

### Database Storage

The polling system automatically saves your output to the `user_integration_content` table:

```typescript
{
  id: 'uuid',                      // Auto-generated
  userId: 'user-123',              // Which user owns this data
  userIntegrationId: 'int-456',    // Which user-integration fetched this
  integrationDomain: 'gmail',      // Your integration domain
  externalId: 'msg-123',           // The 'id' from your output (usually the id of the data on the external server)
  externalTimestamp: Date,         // The 'timestamp' from your output (usually the data the data was created on the external server)
  content: { ... },                // The 'content' from your output (full JSON object)
  contentSize: 1234,               // Auto-calculated size in bytes
  createdAt: Date,                 // When saved to our database
  updatedAt: Date                  // When last updated (this should rarely change but might be useful in some situations)
}
```

### Integration Lifecycle

Here's what happens when your integration runs:

```
1. Polling system creates job in queue
   └─> Job contains: credentials, userIntegrationId, task

2. Worker picks up job
   └─> Creates instance: new GmailIntegration(credentials, contentExists)

3. Worker calls initialize()
   └─> Your code: Set up API client, authenticate

4. Worker calls runTask(task)
   └─> Your code: Execute task, return { output, tasks }
   └─> Your code: Returns follow up tasks as part of the return value

5. Worker saves output to database
   └─> Automatic based on your output format

6. Worker enqueues follow-up tasks
   └─> Your tasks array becomes new jobs in the queue

7. Worker calls shutdown()
   └─> Your code: Clean up connections

8. Repeat steps 2-7 for each task until queue is empty
```

## Preventing Duplicates (Idempotency)

The system provides a `contentExists` callback function to check which items already exist in the database:

```typescript
// In your integration constructor
constructor(credentials: any, contentExists?: ContentExistenceChecker) {
  super(credentials, contentExists);
}

// In your task handler
private async handleGetEmailList(task: GmailTask): Promise<GmailTaskResult> {
  // ... fetch messages from API ...

  // Get all message IDs
  const messageIds = messages.map(m => m.id);

  // Check which ones we already have
  const existingIds = await this.contentExists(messageIds);

  // Only create tasks for messages we don't have yet
  const newMessages = messages.filter(m => !existingIds.has(m.id));

  for (const message of newMessages) {
    tasks.push(
      new GmailTask('downloadEmail', new GmailTaskPayload({
        emailId: message.id,
        pageToken: null,
      }))
    );
  }

  return new GmailTaskResult({ output, tasks });
}
```

This prevents re-downloading content that already exists in your database.

**Always use this pattern** to avoid wasting API quota, database storage, and to avoid duplicate data.

## Common Patterns

### Pattern 1: List → Download

Most integrations follow this pattern:

1. **List task** - Fetch IDs/metadata of items
2. **Download tasks** - Fetch full content for each item

```typescript
// Gmail: getEmailList → downloadEmail
// Google Drive: listFiles → downloadFile
// Slack: getChannels → getMessages
```

### Pattern 2: Pagination

Handle pagination by creating a new list task with a page token:

```typescript
if (response.data.nextPageToken) {
  tasks.push(
    new GmailTask('getEmailList', new GmailTaskPayload({
      emailId: null,
      pageToken: response.data.nextPageToken,
    }))
  );
}
```

### Pattern 3: Recursive Directory Traversal

For file systems, spawn tasks for subdirectories:

```typescript
// FTP example
if (item.type === 'directory') {
  tasks.push(
    new FtpTask('listDirectory', new FtpTaskPayload({
      path: item.path,
    }))
  );
}
```

## Advanced Features

### Declaring What the Integration Needs

Most integrations only need their own credentials. If yours also needs
something outside Yew, such as a service running in its own container (the
Crawler needs a headless browser), add a static `checkAvailability()` to
the class. It returns an `IntegrationAvailability` (from `_base/main.ts`):

```typescript
static async checkAvailability(): Promise<IntegrationAvailability> {
  if (!MY_SERVICE_URL) {
    return {
      available: false,
      title: "The My Service add-on isn't installed",
      message: "What the user can't do until it's installed.",
      docsUrl: 'https://docs.yewsearch.com/docs/homelab/add-ons/my-service',
    };
  }
  return { available: true };
}
```

The backend includes the result as `availability` on every integration it
returns (`GET /v1/integration` and `GET /v1/integration/:domain`). When
`available` is false, the frontend shows `title`, `message` and a link to
`docsUrl` in the add dialog and on the integration's page. You don't add
any frontend code.

- Leave the method out if the integration can always run.
- The check runs on every integration list request, so keep it cheap. To
  probe a service, use `probeService()` from
  `common/service-status/service-probe.ts`, which times out after 2
  seconds and caches the answer for 30.
- A check that throws counts as available, so a bug in a check can't show a
  false warning.

See `crawler/src/availability.ts` for a full example.

### Priority Queue System

The polling system uses job priorities to ensure new emails/content are fetched quickly, even during long-running initial syncs.

**Priority Levels (lower number = higher priority):**

The system uses **gradual priority degradation** - each generation of tasks gets slightly lower priority:

- **Priority 1** - `'start'` tasks from cron (highest)
- **Priority 2** - First generation (email list page 1, fresh downloads)
- **Priority 3** - Second generation (page 2, or downloads from page 1)
- **Priority 4** - Third generation
- **Priority 5+** - Deeper generations
- **Priority 10** - Maximum (deep backfill tasks, capped)

**Why this matters:**

Imagine your initial Gmail sync is downloading 10,000 old emails:
- **Without priorities**: New emails that arrive won't be fetched until all 10,000 old emails are processed (could take hours)
- **With priorities**:
  1. Every minute, a fresh `'start'` task (priority 1) jumps to the front
  2. It discovers 5 new emails and creates download tasks for them (priority 2)
  3. Those 5 new downloads jump ahead of the 9,995 remaining old downloads (priority 5+)
  4. New emails are downloaded within ~1-2 minutes

**Your integration's responsibility:**

When handling the `'start'` task, your integration should:
1. Start from the most recent content (e.g., most recent emails, newest files)
2. Use the `contentExists` callback to skip content that's already downloaded
3. Stop early when you hit content that already exists (see "Early Stop Optimization" below)

### Early Stop Optimization

To prevent subsequent syncs from paginating through thousands of old items, implement an early-stop mechanism:

```typescript
// Add to your task payload
export class GmailTaskPayload {
  emailId?: string | null;
  pageToken?: string | null;
  consecutiveEmptyPages?: number;  // NEW: Track empty pages
}

// In your list handler
private async handleGetEmailList(task: GmailTask): Promise<GmailTaskResult> {
  const { pageToken, consecutiveEmptyPages = 0 } = task.payload;

  // Stop early if we've seen 3 consecutive pages with no new content
  const MAX_EMPTY_PAGES = 3;
  if (consecutiveEmptyPages >= MAX_EMPTY_PAGES) {
    console.log('Stopping pagination - no new content');
    return new GmailTaskResult({ output: [], tasks: [] });
  }

  // ... fetch messages ...

  // Check what's new
  const existingIds = await this.contentExists(messageIds);
  const newMessages = messages.filter(m => !existingIds.has(m.id));

  // Update counter
  const nextEmptyPageCount = newMessages.length > 0 ? 0 : consecutiveEmptyPages + 1;

  // Continue to next page with updated counter
  if (response.data.nextPageToken) {
    tasks.push(
      new GmailTask('getEmailList', new GmailTaskPayload({
        pageToken: response.data.nextPageToken,
        consecutiveEmptyPages: nextEmptyPageCount,
      }))
    );
  }

  return new GmailTaskResult({ output, tasks });
}
```

This way, subsequent syncs stop after checking 3 pages with no new content instead of paginating through the entire history.

### Handling Deletions and Updates

Many integrations need to detect when content has been deleted or modified in the external system (Gmail, Google Calendar, etc.).

#### The Challenge

When a user deletes an email in Gmail, cancels a calendar event, or removes content in any external system, our database still contains a copy of that content. We need a way to detect these changes and update our records accordingly.

**Problems to solve:**
- Content can be deleted while our system is offline
- Full mailbox scans are inefficient for large datasets
- We need to detect changes without excessive API calls
- Race conditions can occur during concurrent syncs

#### Solution: History/Delta API Pattern - already built, this is how it actually works

This isn't a future plan - it's shipped. Gmail and Google Calendar both do
incremental sync with deletion detection today, in two different but
real ways depending on what each provider's API actually offers:

**How it works (Gmail, `src/integration/gmail/src/main.ts`):**

1. **Initial sync** (`'start'` task): if `syncState.historyId` is already
   stored, route straight to the incremental path below instead of a full
   mailbox scan. If not (first sync, or the stored id expired), capture
   the current `historyId` via `users.getProfile` and do a full
   `getEmailList` walk.
2. **Incremental checks** (`'checkChanges'` task): calls
   `users.history.list({ startHistoryId: historyId, historyTypes: [...] })`
   - Gmail's real history/delta endpoint. Deletions in the response
   (`messagesDeleted`) become outputs with **`deleted: true`** set
   directly on the `GmailTaskOutput` (not a `content.action` marker -
   `deleted` is a field every integration's output type already has, see
   `BaseTaskOutput`). Additions spawn new `downloadEmail` tasks.
3. **Store the new token**: the task result's `syncState: { historyId }`
   replaces the stored value for next time.

**How it works (Google Calendar, `src/integration/google-calendar/src/main.ts`):**
Same shape, different token name (`syncToken`/`nextSyncToken` instead of
`historyId`), and deletions arrive inline in the same `listChanges`
response as cancelled events (`status: 'cancelled'`) rather than a
separate deletions array - so no extra per-item lookup is needed to know
something was removed.

**What actually consumes the `deleted: true` flag**: `ContentReconciliationService`
(`src/integration/_polling/content-reconciliation.service.ts`), called
from `PollingService.saveOutput()` for every integration uniformly. For
each output: if `deleted === true`, it soft-deletes the existing row (if
any) and cascades the delete to OpenSearch and embedding chunks; otherwise
it upserts. There's no integration-specific "mark as deleted" method to
implement - setting `deleted: true` on your output is the entire contract.

#### `syncState` round-trips through the polling system

- **In**: `PollingProcessor` passes the stored `user_integration.sync_state`
  into the integration as `credentials.__syncState`, next to
  `credentials.__config`. Read both in the constructor -
  `refreshCredentials()` replaces `this.credentials`.
- **Out**: if a task result has `syncState`, `PollingService.updateSyncState`
  shallow-merges it into the stored value (read fresh, not from the job).
  Set a key to `null` to clear it.
- **Ordering**: the merge runs only after that result's `output` is saved,
  so a token never moves past content that wasn't saved. Return the new
  token from the **last** page of a paginated run, not the first.

#### Scheduling Strategy

History checks should run more frequently than full syncs:

**Full Sync (Initial/Backfill)**:
- Run every 15-60 minutes
- Fetches new content only
- Low priority for deep backfill tasks

**History Check (Changes/Deletes)**:
- Run every 1-5 minutes
- Detects deletions and recent additions
- High priority for real-time updates

#### API-Specific Examples

**Gmail History API**
- Endpoint: `GET /gmail/v1/users/me/history?startHistoryId={id}`
- Token: `syncState.lastHistoryId`
- Changes: `messagesAdded`, `messagesDeleted`, `labelsAdded`, `labelsRemoved`
- Expiration: ~1 week - must handle `404` errors and fall back to full sync

**Slack Conversations API**
- Endpoint: Cursor-based pagination with timestamps
- Token: `syncState.lastMessageTs`
- Changes: Compare timestamps, check for `is_deleted: true` flag

**Microsoft Graph API**
- Endpoint: `GET /me/messages/delta?$deltatoken={token}`
- Token: `syncState.deltaToken`
- Changes: Returns `@removed` annotation for deleted items

#### Fallback Strategy

If history is unavailable (token expired, API doesn't support it):

1. **Weekly Full Comparison**: Fetch all external IDs from the API
2. **Compare with Database**: Find content in DB that's not in API response
3. **Mark as Deleted**: Soft-delete missing items
4. **Update History Token**: Get new token for future incremental syncs

#### Best Practices

✅ **DO**:
- Use soft deletes (`deleted_at`, `is_deleted`) rather than hard deletes
- Store history tokens in `syncState` for persistence
- Handle token expiration gracefully (fall back to full sync)
- Run history checks frequently (1-5 minutes)
- Use high priority for history check tasks
- Filter deleted content from user queries by default

**DON'T**:
- Hard delete content (you lose audit trail)
- Ignore token expiration (can miss deletions)
- Check history too infrequently (defeats the purpose)
- Use same frequency as full sync (inefficient)
- Forget to handle race conditions (multiple workers)

## Reference

### Complete Integration Checklist

- [ ] Define task types for your integration (must include `'start'` as first type)
- [ ] Handle the `'start'` task in `runTask()` method
- [ ] Create credential class extending `BaseAuthCredentials`
- [ ] Implement `initialize()` for authentication
- [ ] Implement `validateAuthentication()`
- [ ] Implement `runTask()` with routing to handlers
- [ ] Create handler for each task type
- [ ] Return output in correct format (code, id, content, timestamp)
- [ ] Define your content structure (what fields go in the content object)
- [ ] Use `contentExists` to prevent duplicates
- [ ] Handle pagination by creating new tasks
- [ ] Implement early stop optimization (track consecutive empty pages)
- [ ] Create `manifest.json` with all task types listed and an accurate `authType` (`"oauth"` or `"credentials"`)
- [ ] Register integration with `integration()` export
- [ ] (Optional) Implement history/delta checking for deletions

### Complete Gmail Example

See `src/integration/gmail/src/main.ts` for a complete, working example that demonstrates:

- OAuth2 authentication
- Pagination (email list with pageToken)
- Idempotency (checking for existing emails)
- Early stop optimization (consecutive empty pages)
- Structured output format
- Task spawning pattern
- Error handling
- Priority queue integration

### Next Steps

After creating your integration:

1. **Add to Integration Loader** - The system auto-discovers integrations in `src/integration/*/src/main.ts`
2. **Create User Integration** - Use the CLI to link a user to your integration
3. **Monitor** - Watch logs and database to verify data is being fetched
4. **Optimize** - Add rate limiting, better error handling, retry logic as needed

### Troubleshooting

**Q: My integration isn't being picked up**
- Check the manifest.json exists
- Verify the integration() function is exported
- Restart the backend to reload integrations

**Q: Tasks aren't spawning**
- Ensure you're returning tasks in the result
- Check task types match your defined types
- Verify payload structure is correct

**Q: Content isn't saving**
- Check output has `code: 200`
- Verify `id` field exists (must be the external system's unique ID)
- Make sure `content` is a valid object
- Ensure `timestamp` is a valid Date object

**Q: Duplicates are being created**
- Use the `contentExists` callback to check existing items
- Ensure `id` field is the external system's unique ID (not a randomly generated one)
- Check idempotency logic in your task handlers
- Verify you're filtering out existing IDs before creating download tasks

**Q: New content takes too long to appear**
- Verify your `'start'` task starts from the most recent content
- Check that you're using `contentExists` to skip already-downloaded items
- Implement early stop optimization
- Ensure tasks are being created with appropriate priorities
