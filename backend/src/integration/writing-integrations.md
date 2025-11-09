# Writing Integrations

## What is an Integration?

An integration is a plugin that connects to an external service (Gmail, Slack, Google Drive, etc.) and fetches content into your system. Each integration is a self-contained module that knows how to authenticate with the service and retrieve data.

## How Integrations Work

Integrations use a **task-based architecture** where work is broken into small, independent tasks:

1. **Initial Task** - The polling system creates an initial task (e.g., "get email list")
2. **Task Execution** - The integration runs the task and returns two things:
   - `output` - Data to save to the database
   - `tasks` - New tasks to run (for pagination, downloading files, etc.)
3. **Recursive Processing** - New tasks are queued and processed, spawning more tasks until done

**Example: Gmail Flow**

```
1. Task: getEmailList
   → Returns: 50 email IDs + "next page" task

2. Tasks: 50 x downloadEmail + 1 x getEmailList (next page)
   → Each downloadEmail returns: email content
   → getEmailList returns: 50 more email IDs + "next page" task

3. Process continues until no more pages
```

## Integration File Structure

```
backend/src/integration/gmail/
├── src/
│   └── main.ts           # Integration code
├── manifest.json         # Integration metadata
└── package.json          # Dependencies (tracked but not used yet)
```

## Writing Your First Integration

### 1. Define Your Types

Every integration needs these types:

**IMPORTANT:** All integrations must support a `'start'` task type. This is used by the polling system to initiate fresh syncs every minute with high priority.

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

### 2. Create Your Integration Class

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

### 3. Implement Task Handlers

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

// Define the output type for your integration
interface GmailOutput {
  code: number;
  id: string;
  content: {
    subject: string;
    from: string;
    to: string;
    cc: string;
    body: string;
    threadId: string;
    labelIds: string[];
    hasAttachments: boolean;
    attachmentCount: number;
  };
  timestamp: Date | null;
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
    const to = this.extractTo(response.data);
    const cc = this.extractCc(response.data);
    const attachments = this.extractAttachments(response.data);
    const internalDate = response.data.internalDate
      ? new Date(parseInt(response.data.internalDate))
      : null;

    // Create output in the required format
    output.push({
      code: 200,
      id: emailId!,
      timestamp: internalDate,
      content: {
        subject: subject || '(No Subject)',
        from,
        to,
        cc,
        body: response.data.snippet || '',
        threadId: response.data.threadId || '',
        labelIds: response.data.labelIds || [],
        hasAttachments: attachments.length > 0,
        attachmentCount: attachments.length,
      },
    });
  } catch (error) {
    console.error(`Error downloading email ${emailId}:`, error);
    output.push({
      code: 500,
      id: emailId!,
      timestamp: null,
      content: {
        subject: 'Error',
        from: '',
        to: '',
        cc: '',
        body: 'Failed to download email',
        threadId: '',
        labelIds: [],
        hasAttachments: false,
        attachmentCount: 0,
      },
    });
  }

  return new GmailTaskResult({ output, tasks });
}

// Helper to extract subject from email headers
private extractSubject(messageData: any): string {
  const headers = messageData.payload?.headers || [];
  const subjectHeader = headers.find(
    (h: any) => h.name.toLowerCase() === 'subject'
  );
  return subjectHeader?.value || '';
}

private extractFrom(messageData: any): string {
  const headers = messageData.payload?.headers || [];
  const fromHeader = headers.find(
    (h: any) => h.name.toLowerCase() === 'from'
  );
  return fromHeader?.value || '';
}

private extractTo(messageData: any): string {
  const headers = messageData.payload?.headers || [];
  const toHeader = headers.find(
    (h: any) => h.name.toLowerCase() === 'to'
  );
  return toHeader?.value || '';
}

private extractCc(messageData: any): string {
  const headers = messageData.payload?.headers || [];
  const ccHeader = headers.find(
    (h: any) => h.name.toLowerCase() === 'cc'
  );
  return ccHeader?.value || '';
}

private extractAttachments(messageData: any): any[] {
  const attachments: any[] = [];

  const findAttachments = (part: any) => {
    if (part.filename && part.body?.attachmentId) {
      attachments.push({
        filename: part.filename,
        mimeType: part.mimeType,
        attachmentId: part.body.attachmentId,
        size: part.body.size || 0,
      });
    }

    if (part.parts) {
      part.parts.forEach((subPart: any) => findAttachments(subPart));
    }
  };

  if (messageData.payload) {
    findAttachments(messageData.payload);
  }

  return attachments;
}
```

### 4. Register Your Integration

At the end of your `main.ts` file:

```typescript
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: GmailIntegration,
  };
};
```

### 5. Create manifest.json

```json
{
  "domain": "gmail",
  "name": "Gmail",
  "version": "1.0.0",
  "description": "Gmail email integration",
  "author": "Your Name",
  "controlFlow": {
    "initialTaskType": "getEmailList",
    "taskTypes": ["getEmailList", "downloadEmail"]
  }
}
```

## Output Format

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

**Example for Google Drive:**
```typescript
{
  code: 200,
  id: 'file-def456',
  timestamp: new Date('2025-11-08T15:20:00Z'),
  content: {
    filename: 'Report.pdf',
    mimeType: 'application/pdf',
    size: 1048576,
    path: '/Documents/Reports/Report.pdf',
    owner: 'alice@example.com',
    sharedWith: ['bob@example.com'],
    version: 3,
  }
}
```

## Database Storage

The polling system automatically saves your output to the `user_integration_content` table:

```typescript
{
  id: 'uuid',                      // Auto-generated
  userId: 'user-123',              // From user integration
  userIntegrationId: 'int-456',    // Which integration fetched this
  integrationDomain: 'gmail',      // Your integration domain
  externalId: 'msg-123',           // The 'id' from your output
  externalTimestamp: Date,         // The 'timestamp' from your output
  content: { ... },                // The 'content' from your output (full JSON object)
  contentSize: 1234,               // Auto-calculated size in bytes
  createdAt: Date,                 // When saved to our database
  updatedAt: Date                  // When last updated
}
```

## Idempotency (Preventing Duplicates)

The system provides a callback function to check which items already exist in the database:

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

## Priority Queue System

The polling system uses job priorities to ensure new emails/content are fetched quickly, even during long-running initial syncs:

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
  3. Those 5 new downloads jump ahead of the 9,995 remaining old downloads (priority 5)
  4. New emails are downloaded within ~1-2 minutes

**Gradual Priority Degradation:**

Each generation of tasks gets priority = parent priority + 1 (capped at 10):
- `start` (priority 1) spawns tasks → priority 2
- Those tasks spawn more → priority 3
- Those tasks spawn more → priority 4
- And so on until priority 10 (minimum)

This means fresh syncs maintain their advantage for several generations, allowing them to work their way through the queue even as they spawn multiple levels of tasks.

**Your integration's responsibility:**

When handling the `'start'` task, your integration should:
1. Start from the most recent content (e.g., most recent emails, newest files)
2. Use the `contentExists` callback to skip content that's already downloaded
3. Stop early when you hit content that already exists (see "Early Stop Optimization" below)

## Early Stop Optimization

To prevent subsequent syncs from paginating through thousands of old items, implement an early-stop mechanism:

```typescript
// Track consecutive pages with no new content
const MAX_EMPTY_PAGES = 3;
if (consecutiveEmptyPages >= MAX_EMPTY_PAGES) {
  // Stop - we've gone deep enough
  return new GmailTaskResult({ output: [], tasks: [] });
}

// Check what's new
const existingIds = await this.contentExists(messageIds);
const newMessages = messages.filter(m => !existingIds.has(m.id));

// Update counter
const nextEmptyPageCount = newMessages.length > 0 ? 0 : consecutiveEmptyPages + 1;
```

This way, subsequent syncs stop after checking 3 pages with no new content instead of paginating through the entire history.

## What Gets Called When?

Here's the lifecycle of your integration:

```
1. Polling system creates job in queue
   └─> Job contains: credentials, userIntegrationId, task

2. Worker picks up job
   └─> Creates instance: new GmailIntegration(credentials, contentExists)

3. Worker calls initialize()
   └─> Your code: Set up API client, authenticate

4. Worker calls runTask(task)
   └─> Your code: Execute task, return { output, tasks }

5. Worker saves output to database
   └─> Automatic based on your output format

6. Worker enqueues follow-up tasks
   └─> Your tasks array becomes new jobs in the queue

7. Worker calls shutdown()
   └─> Your code: Clean up connections

8. Repeat steps 2-7 for each task until queue is empty
```

## Checklist for New Integrations

- [ ] Define task types for your integration (must include `'start'` as first type)
- [ ] Handle the `'start'` task in `runTask()` method
- [ ] Create credential class
- [ ] Implement `initialize()` for authentication
- [ ] Implement `validateAuthentication()`
- [ ] Implement `runTask()` with routing to handlers
- [ ] Create handler for each task type
- [ ] Return output in correct format (code, id, content, timestamp)
- [ ] Define your content structure (what fields go in the content object)
- [ ] Use `contentExists` to prevent duplicates
- [ ] Handle pagination by creating new tasks
- [ ] Create `manifest.json`
- [ ] Register integration with `integration()` export

## Complete Gmail Example

See `src/integration/gmail/src/main.ts` for a complete, working example that demonstrates:

- OAuth2 authentication
- Pagination (email list with pageToken)
- Idempotency (checking for existing emails)
- Structured output format
- Task spawning pattern
- Error handling

## Next Steps

After creating your integration:

1. **Add to Integration Loader** - The system auto-discovers integrations in `src/integration/*/src/main.ts`
2. **Create User Integration** - Use the CLI to link a user to your integration
3. **Monitor** - Watch logs and database to verify data is being fetched
4. **Optimize** - Add rate limiting, better error handling, retry logic as needed

## Need Help?

Common questions:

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
