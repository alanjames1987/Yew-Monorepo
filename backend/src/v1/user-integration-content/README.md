# User Integration Content

The user-integration-content service stores actual content retrieved from user integrations - emails, FTP files, Slack messages, API responses, and more. Each record references a user-integration (which contains auth/connection info) and stores the content along with metadata about when and how it was retrieved.

## Design Philosophy

Following patterns from **Home Assistant** and **N8N**, we use:
- **Indexed foreign keys** for fast filtering (user, integration, status, dates)
- **JSONB for flexible content** - each integration type has different fields
- **Simple V1, evolve based on data** - start with inline storage, migrate to external (S3) when needed

## Storage Strategy (Phased Approach)

### V1: Everything Inline (Current)

Store all content in PostgreSQL JSONB fields for simplicity.

**Why:**
- Simple architecture (single database)
- Atomic operations (content + metadata together)
- Most content is small (emails, messages, API responses)
- Don't build external storage until data proves we need it

**V1 Monitoring:**
- Track `contentSize` for every record
- Log warnings when content > 1MB
- Monitor: "How many records exceed 100KB?"
- Make data-driven decision about when to add external storage

### Future: Hybrid Storage (When Needed)

When data shows large content is common, add external blob storage (S3/MinIO):

**Hybrid Logic:**
- Small content (< 100KB): Store inline in JSONB
- Large content (> 100KB): Store in S3, reference in database
- `isExternalContent` flag indicates which storage is used

**This is what N8N does** - configurable storage backend based on deployment size.

### Schema Already Prepared

The schema includes external storage fields (nullable, unused in V1):
- `contentStorageKey` - S3 reference for large content
- `isExternalContent` - boolean flag
- `contentChecksum` - for verification

When we implement external storage, no schema migration needed - just populate these fields.

## Search Strategy (Phased Approach)

### V1: PostgreSQL Indexed Queries

Fast queries on indexed fields:
- Filter by user, integration, date range, status
- All foreign keys and common fields are indexed
- Content/metadata fields are JSONB (not indexed)

### Future: Elasticsearch

When advanced search is needed:
- Full-text search across email bodies, subjects, file contents
- Filter by content-specific fields (sender, recipient, file type, etc.)
- Aggregations and faceted search
- PostgreSQL remains source of truth, Elasticsearch is read-only search index

## Schema

| Field                       | Type            | Indexed | V1 Usage | Description                                                                          |
| --------------------------- | --------------- | ------- | -------- | ------------------------------------------------------------------------------------ |
| **id**                      | UUID            | ✅ PK   | ✅       | Unique record identifier                                                             |
| **user_id**                 | UUID            | ✅ FK   | ✅       | References the user who owns this content                                            |
| **user_integration_id**     | UUID            | ✅ FK   | ✅       | References the user-integration that retrieved this content                          |
| **integration_domain**      | varchar         | ✅      | ✅       | Integration source (e.g. `gmail`, `ftp`, `slack`)                                    |
| **content_type**            | varchar         | ✅      | ✅       | Type of content (e.g. `email`, `file`, `message`)                                    |
| **content**                 | JSONB           | ❌      | ✅       | The actual content data - flexible structure per integration                         |
| **content_metadata**        | JSONB           | ❌      | ✅       | Additional metadata about the content                                                |
| **content_size**            | bigint          | ❌      | ✅       | Size in bytes - used to track if external storage is needed                          |
| **content_storage_key**     | varchar         | ❌      | ⚠️ Future | S3 reference for large content (null in V1)                                         |
| **is_external_content**     | boolean         | ❌      | ⚠️ Future | True if content is in S3 (always false in V1)                                       |
| **content_checksum**        | varchar         | ❌      | ⚠️ Future | SHA-256 checksum for external content verification (null in V1)                     |
| **external_id**             | varchar         | ✅      | ✅       | Original ID from external system (Gmail message ID, FTP path, etc.)                  |
| **external_timestamp**      | timestamp       | ✅      | ✅       | When content was created in the external system                                      |
| **retrieved_at**            | timestamp       | ✅      | ✅       | When we retrieved this content                                                       |
| **status**                  | enum            | ✅      | ✅       | Processing state: `pending`, `processed`, `archived`, `error`                        |
| **created_at**              | timestamp       | ✅      | ✅       | When this record was created                                                         |
| **updated_at**              | timestamp       | ✅      | ✅       | When this record was last updated                                                    |
| **deleted_at**              | timestamp       | ❌      | ✅       | Soft delete timestamp                                                                |

## Example Records

### Gmail Email (Small - Inline Storage)

```json
{
  "id": "content_789",
  "userId": "user_123",
  "userIntegrationId": "ui_456",
  "integrationDomain": "gmail",
  "contentType": "email",
  "content": {
    "from": "sender@example.com",
    "to": "user@example.com",
    "subject": "Project Update",
    "bodyText": "Here is the latest update on the project...",
    "bodyHtml": "<html><body>Here is the latest update...</body></html>"
  },
  "contentMetadata": {
    "messageId": "<msg123@gmail.com>",
    "threadId": "thread_456",
    "labels": ["INBOX", "IMPORTANT"],
    "hasAttachments": false
  },
  "contentSize": 2543,
  "contentStorageKey": null,
  "isExternalContent": false,
  "contentChecksum": null,
  "externalId": "18a4b5c6d7e8f9",
  "externalTimestamp": "2025-10-10T09:30:00Z",
  "retrievedAt": "2025-10-10T10:00:00Z",
  "status": "processed",
  "createdAt": "2025-10-10T10:00:05Z",
  "updatedAt": "2025-10-10T10:00:15Z"
}
```

### Gmail Email with Attachments (Reference to External Files)

```json
{
  "id": "content_790",
  "userId": "user_123",
  "userIntegrationId": "ui_456",
  "integrationDomain": "gmail",
  "contentType": "email",
  "content": {
    "from": "sender@example.com",
    "to": "user@example.com",
    "subject": "Q4 Report",
    "bodyText": "Please review the attached report."
  },
  "contentMetadata": {
    "messageId": "<msg124@gmail.com>",
    "threadId": "thread_457",
    "labels": ["INBOX"],
    "hasAttachments": true,
    "attachments": [
      {
        "filename": "q4_report.pdf",
        "storageUrl": "s3://yew-attachments/user_123/q4_report.pdf",
        "size": 5242880,
        "mimeType": "application/pdf"
      }
    ]
  },
  "contentSize": 1832,
  "contentStorageKey": null,
  "isExternalContent": false,
  "externalId": "18a4b5c6d7e8fa",
  "externalTimestamp": "2025-10-10T11:00:00Z",
  "retrievedAt": "2025-10-10T11:05:00Z",
  "status": "processed"
}
```

**Note:** Email body is inline, but large attachment is stored in S3 (referenced in metadata). This keeps the database row small.

### FTP CSV File (Large - Would Use External Storage in Future)

```json
{
  "id": "content_791",
  "userId": "user_123",
  "userIntegrationId": "ui_457",
  "integrationDomain": "ftp",
  "contentType": "file",
  "content": {
    "filename": "invoices_2025_10.csv",
    "filepath": "/uploads/invoices/invoices_2025_10.csv",
    "mimeType": "text/csv",
    "rows": 15234,
    "columns": ["invoice_id", "customer", "amount", "date"],
    "preview": "invoice_id,customer,amount,date\n12345,Acme Corp,1500.00,2025-10-01\n..."
  },
  "contentMetadata": {
    "size": 2453892,
    "lastModified": "2025-10-09T23:45:00Z",
    "permissions": "rw-r--r--",
    "encoding": "utf-8",
    "checksum": "sha256:abc123..."
  },
  "contentSize": 2453892,
  "contentStorageKey": null,
  "isExternalContent": false,
  "externalId": "/uploads/invoices/invoices_2025_10.csv",
  "externalTimestamp": "2025-10-09T23:45:00Z",
  "retrievedAt": "2025-10-10T01:00:00Z",
  "status": "processed"
}
```

**V1:** This 2.4MB file is stored inline (in JSONB). Warning logged for monitoring.

**Future:** When we implement external storage, files > 100KB would be stored in S3:
```json
{
  "content": null,
  "contentStorageKey": "s3://yew-content/user_123/content_791.csv",
  "isExternalContent": true,
  "contentChecksum": "sha256:abc123..."
}
```

### Slack Message (Tiny - Always Inline)

```json
{
  "id": "content_792",
  "userId": "user_123",
  "userIntegrationId": "ui_458",
  "integrationDomain": "slack",
  "contentType": "message",
  "content": {
    "channelId": "C123456",
    "channelName": "engineering",
    "sender": "john.doe",
    "senderName": "John Doe",
    "message": "Hey team, the deployment is complete!",
    "mentions": ["@jane", "@bob"],
    "reactions": [
      {"emoji": "thumbsup", "count": 5},
      {"emoji": "rocket", "count": 3}
    ],
    "threadTs": null
  },
  "contentMetadata": {
    "messageType": "message",
    "isThread": false,
    "replyCount": 0
  },
  "contentSize": 487,
  "contentStorageKey": null,
  "isExternalContent": false,
  "externalId": "1234567890.123456",
  "externalTimestamp": "2025-10-10T14:30:00Z",
  "retrievedAt": "2025-10-10T14:30:05Z",
  "status": "processed"
}
```

**Note:** Slack messages are almost always < 10KB, perfect for inline storage.

## V1 Query Patterns

Fast queries using indexed fields:

```sql
-- Get all content for a user
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
ORDER BY retrieved_at DESC;

-- Get all emails from Gmail for a user
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND integration_domain = 'gmail'
AND content_type = 'email'
ORDER BY external_timestamp DESC;

-- Get content from specific integration connection
SELECT * FROM user_integration_content
WHERE user_integration_id = 'ui_456'
ORDER BY retrieved_at DESC;

-- Get content from last 7 days
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND retrieved_at > NOW() - INTERVAL '7 days';

-- Get pending/error content that needs processing
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND status IN ('pending', 'error')
ORDER BY retrieved_at ASC;

-- Monitor: How many large records? (guides external storage decision)
SELECT
  integration_domain,
  content_type,
  COUNT(*) as count,
  AVG(content_size) as avg_size_kb,
  MAX(content_size) as max_size_kb
FROM user_integration_content
WHERE content_size > 102400 -- > 100KB
GROUP BY integration_domain, content_type
ORDER BY max_size_kb DESC;
```

## Content Size Guidelines

| Content Type           | Typical Size | V1 Storage | Future Storage |
| ---------------------- | ------------ | ---------- | -------------- |
| Slack message          | 1-10KB       | Inline     | Inline         |
| Email body (text only) | 5-50KB       | Inline     | Inline         |
| Email with threading   | 50-200KB     | Inline     | Inline/S3      |
| Small API response     | 10-100KB     | Inline     | Inline/S3      |
| FTP config file        | 1-20KB       | Inline     | Inline         |
| FTP CSV file           | 100KB-10MB   | Inline ⚠️  | S3             |
| Email attachments      | 1MB-100MB    | S3 ref     | S3             |
| FTP binary files       | 1MB-1GB      | S3 ref     | S3             |

**V1 Warnings:**
- Content > 1MB: Log warning (might want external storage)
- Content > 10MB: Log error (should use external storage)

## Migration Path

### Phase 1: V1 (Current)
- ✅ Store all content inline in JSONB
- ✅ Track `contentSize` for monitoring
- ✅ Log warnings for large content
- ✅ Schema includes external storage fields (unused)

### Phase 2: Add External Storage (When Data Justifies)

Triggers:
- Many records > 100KB
- Database size growing too fast
- Performance degradation on queries

Implementation:
1. Set up S3/MinIO bucket
2. Add storage service (upload/download)
3. Implement hybrid logic in service layer
4. Background job: Migrate existing large records to S3
5. New content: Auto-route based on size threshold

### Phase 3: Elasticsearch (When Search Needed)

Triggers:
- Users need to search within email bodies
- Need to filter by sender, recipient, etc.
- Want faceted search and aggregations

Implementation:
1. Set up Elasticsearch cluster
2. Create index mapping per content type
3. Index on content creation/update (event-driven)
4. Keep PostgreSQL as source of truth
5. Elasticsearch is read-only search layer

## API Patterns

### Service Method: Create Content

```typescript
async createOne(values: CreateContentInput): Promise<UserIntegrationContent> {
  // Calculate content size
  const contentJson = JSON.stringify(values.content);
  const contentSize = Buffer.byteLength(contentJson, 'utf8');

  // V1: Log warning for large content
  if (contentSize > 1024 * 1024) { // 1MB
    this.logger.warnWithContext(
      contentLogs.largeContentWarning.replace({
        size: (contentSize / 1024 / 1024).toFixed(2),
        integration: values.integrationDomain,
        type: values.contentType,
      }),
      context,
    );
  }

  // V1: Always store inline
  const entity = this.repository.create({
    ...values,
    content: values.content,
    contentSize,
    isExternalContent: false,
    contentStorageKey: null,
  });

  return this.toContent(await this.repository.save(entity));
}
```

### Service Method: Read Content (Future-Proof)

```typescript
async readOne(values: ReadOneInput): Promise<UserIntegrationContent> {
  const entity = await this.repository.findOne({ where: { id: values.id } });

  if (!entity) {
    throw new ContentNotFoundError(values.id);
  }

  // V1: Content is always inline
  // Future: Check isExternalContent flag and fetch from S3 if needed
  if (entity.isExternalContent) {
    // Future implementation:
    // const contentJson = await this.storageService.download(entity.contentStorageKey);
    // return { ...this.toContent(entity), content: JSON.parse(contentJson) };
  }

  return this.toContent(entity);
}
```

## Summary

**V1 Focus:**
- ✅ Simple architecture (PostgreSQL only)
- ✅ Fast development (no external storage to configure)
- ✅ Monitoring (track content sizes)
- ✅ Future-ready (schema prepared for external storage)

**Decision Points:**
- Add S3/MinIO when: Many records > 100KB OR database growing too fast
- Add Elasticsearch when: Users need content-specific search

**Inspired by:** Home Assistant (hybrid storage) and N8N (configurable backends)
