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
| **content**                 | JSONB           | ❌      | ✅       | The actual content data - flexible structure per integration                         |
| **content_size**            | int             | ❌      | ✅       | Size in bytes - used to track if external storage is needed                          |
| **external_id**             | varchar         | ✅      | ✅       | Original ID from external system (Gmail message ID, FTP path, etc.)                  |
| **external_timestamp**      | timestamp       | ✅      | ✅       | When content was created in the external system                                      |
| **searchable_text**         | text            | ❌      | ✅       | Searchable text generated from content for full-text search                          |
| **created_at**              | timestamp       | ❌      | ✅       | When this record was created                                                         |
| **updated_at**              | timestamp       | ❌      | ✅       | When this record was last updated                                                    |
| **deleted_at**              | timestamp       | ❌      | ✅       | Soft delete timestamp                                                                |

## Example Records

### Gmail Email (Small - Inline Storage)

```json
{
  "id": "content_789",
  "userId": "user_123",
  "userIntegrationId": "ui_456",
  "integrationDomain": "gmail",
  "content": {
    "from": "sender@example.com",
    "to": "user@example.com",
    "subject": "Project Update",
    "bodyText": "Here is the latest update on the project...",
    "bodyHtml": "<html><body>Here is the latest update...</body></html>"
  },
  "contentSize": 2543,
  "externalId": "18a4b5c6d7e8f9",
  "externalTimestamp": "2025-10-10T09:30:00Z",
  "searchableText": "Project Update sender@example.com user@example.com Here is the latest update on the project...",
  "createdAt": "2025-10-10T10:00:05Z",
  "updatedAt": "2025-10-10T10:00:15Z",
  "deletedAt": null
}
```

### Slack Message (Tiny - Always Inline)

```json
{
  "id": "content_792",
  "userId": "user_123",
  "userIntegrationId": "ui_458",
  "integrationDomain": "slack",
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
  "contentSize": 487,
  "externalId": "1234567890.123456",
  "externalTimestamp": "2025-10-10T14:30:00Z",
  "searchableText": "engineering John Doe Hey team, the deployment is complete!",
  "createdAt": "2025-10-10T14:30:05Z",
  "updatedAt": "2025-10-10T14:30:05Z",
  "deletedAt": null
}
```

**Note:** Slack messages are almost always < 10KB, perfect for inline storage.

## Searchable Text Generation

The `searchable_text` field enables full-text search across all content. Each integration defines how to convert its content structure into searchable text via the `toSearchableText()` method.

### How It Works

1. **During Content Ingestion:** When content is retrieved from an integration, the integration's `toSearchableText()` method is called
2. **Text Extraction:** The method extracts relevant text fields from the content structure
3. **Storage:** The generated text is stored in the `searchable_text` column
4. **Search:** The search service queries this field using PostgreSQL's full-text search

### Integration Examples

**Gmail Integration:**
```typescript
toSearchableText(content): string {
  return [
    content.subject,
    content.from,
    content.to,
    content.bodyText,
  ].filter(Boolean).join(' ');
}
```

Result: `"Project Update sender@example.com user@example.com Here is the latest update on the project..."`

**Slack Integration:**
```typescript
toSearchableText(content): string {
  return [
    content.channelName,
    content.senderName,
    content.message,
  ].filter(Boolean).join(' ');
}
```

Result: `"engineering John Doe Hey team, the deployment is complete!"`

**FTP Integration:**
```typescript
toSearchableText(content): string {
  return [
    content.filename,
    content.filepath,
    content.preview?.substring(0, 1000), // First 1000 chars
  ].filter(Boolean).join(' ');
}
```

Result: `"invoices_2025_10.csv /uploads/invoices/invoices_2025_10.csv invoice_id,customer,amount,date..."`

### Search Query

The search service uses PostgreSQL's full-text search capabilities:

```sql
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND to_tsvector('english', searchable_text) @@ plainto_tsquery('english', 'project update')
ORDER BY ts_rank(to_tsvector('english', searchable_text), plainto_tsquery('english', 'project update')) DESC
LIMIT 10;
```

### Benefits

- **Fast searches:** PostgreSQL's built-in full-text search (good for < 10M records)
- **Relevance ranking:** Results sorted by how well they match the query
- **Flexible:** Each integration controls what fields are searchable
- **Simple:** No external search engine needed (V1)
- **Future-ready:** Can migrate to Elasticsearch when needed (Phase 3)

## V1 Query Patterns

Fast queries using indexed fields:

```sql
-- Get all content for a user
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
ORDER BY external_timestamp DESC;

-- Get all emails from Gmail for a user
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND integration_domain = 'gmail'
ORDER BY external_timestamp DESC;

-- Get content from specific integration connection
SELECT * FROM user_integration_content
WHERE user_integration_id = 'ui_456'
ORDER BY external_timestamp DESC;

-- Get content from last 7 days
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND external_timestamp > NOW() - INTERVAL '7 days';

-- Full-text search across all content
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND to_tsvector('english', searchable_text) @@ plainto_tsquery('english', 'meeting notes')
ORDER BY ts_rank(to_tsvector('english', searchable_text), plainto_tsquery('english', 'meeting notes')) DESC,
         external_timestamp DESC
LIMIT 10;

-- Monitor: How many large records? (guides external storage decision)
SELECT
  integration_domain,
  COUNT(*) as count,
  AVG(content_size) as avg_size_bytes,
  MAX(content_size) as max_size_bytes
FROM user_integration_content
WHERE content_size > 102400 -- > 100KB
GROUP BY integration_domain
ORDER BY max_size_bytes DESC;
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
