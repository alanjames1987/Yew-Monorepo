# Content Storage Strategy: Inline vs External

## The Problem

Should we store the entire contents of files (FTP files, email attachments, large API responses) in the PostgreSQL database, or externally in blob storage (S3/MinIO)?

---

## Option 1: Everything Inline (in JSONB)

Store all content in the `content` JSONB field.

### Pros

✅ **Simple architecture** - One system (PostgreSQL), no external dependencies
✅ **Atomic operations** - File and metadata saved together, no orphaned data
✅ **Transactional** - ACID guarantees for content and metadata
✅ **Easier backups** - Single database backup contains everything
✅ **Consistent queries** - Everything in one place
✅ **No sync issues** - Can't have metadata without content

### Cons

❌ **Database bloat** - Large files make database huge and slow
❌ **Row size limits** - PostgreSQL max row size is 1GB, but practical limit much lower
❌ **Performance degradation** - Large JSONB fields slow down even indexed queries
❌ **Expensive storage** - Database storage costs more than blob storage
❌ **Backup/restore time** - Large database takes forever to backup/restore
❌ **Memory issues** - Loading a record with 500MB file eats server memory
❌ **Binary data inefficiency** - Storing binary as base64 increases size 33%

### When This Works

- Content is always small (< 100KB)
- You have few records (thousands, not millions)
- Cost is not a concern
- Simplicity is top priority

---

## Option 2: Everything External (S3/MinIO)

Store all content in blob storage, only reference in database.

### Pros

✅ **Unlimited scale** - Files can be any size (GBs, TBs)
✅ **Cost-effective** - Blob storage is ~90% cheaper than database storage
✅ **Database stays fast** - Small rows, fast queries
✅ **CDN-friendly** - Can serve files directly from S3 with CloudFront
✅ **Lifecycle policies** - Auto-archive old files to Glacier
✅ **Binary-friendly** - Designed for binary files
✅ **Parallel access** - Users can download files without hitting database

### Cons

❌ **Two systems** - Database + blob storage to manage
❌ **Consistency issues** - Can have orphaned files or missing files
❌ **Extra latency** - Need network call to retrieve content
❌ **Complex cleanup** - Deleting record must also delete blob
❌ **More infrastructure** - S3/MinIO to configure and maintain
❌ **Harder local dev** - Need to run MinIO or mock S3 locally

### When This Works

- Content is large or varies greatly in size
- You have millions of records
- Cost is a concern
- You need CDN/direct download capabilities

---

## Option 3: Hybrid Approach (Like N8N)

Store small content inline, large content externally, with flag to indicate which.

### Schema

```typescript
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  // ... other fields ...

  // Small content stored here (< threshold)
  @Column({ type: 'jsonb', nullable: true })
  content: Record<string, any>;

  // Large content reference (> threshold)
  @Column({ type: 'varchar', nullable: true })
  contentStorageKey: string; // e.g., "s3://bucket/user_123/content_456.json"

  @Column({ type: 'boolean', default: false })
  isExternalContent: boolean;

  @Column({ type: 'bigint', nullable: true })
  contentSize: number; // In bytes

  @Column({ type: 'varchar', nullable: true })
  contentChecksum: string; // For verification
}
```

### Service Logic

```typescript
@Injectable()
export class UserIntegrationContentService {
  private readonly INLINE_THRESHOLD = 100 * 1024; // 100KB

  async createOne(values: CreateContentInput): Promise<UserIntegrationContent> {
    const contentJson = JSON.stringify(values.content);
    const contentSize = Buffer.byteLength(contentJson, 'utf8');

    let entity: Partial<UserIntegrationContentEntity>;

    if (contentSize < this.INLINE_THRESHOLD) {
      // Small content: store inline
      entity = {
        ...values,
        content: values.content,
        contentStorageKey: null,
        isExternalContent: false,
        contentSize,
      };
    } else {
      // Large content: store externally
      const storageKey = `users/${values.userId}/content/${uuid()}.json`;
      await this.storageService.upload(storageKey, contentJson);

      entity = {
        ...values,
        content: null,
        contentStorageKey: storageKey,
        isExternalContent: true,
        contentSize,
        contentChecksum: this.calculateChecksum(contentJson),
      };
    }

    return this.toContent(await this.repository.save(entity));
  }

  async readOneWithContent(
    id: string,
  ): Promise<UserIntegrationContentWithData> {
    const entity = await this.repository.findOne({ where: { id } });

    if (!entity) {
      throw new ContentNotFoundError(id);
    }

    let content: any;

    if (entity.isExternalContent) {
      // Fetch from external storage
      const contentJson = await this.storageService.download(
        entity.contentStorageKey,
      );
      content = JSON.parse(contentJson);
    } else {
      // Already in database
      content = entity.content;
    }

    return {
      ...this.toContent(entity),
      content,
    };
  }
}
```

### Pros

✅ **Best of both worlds** - Simple for small, scalable for large
✅ **Performance** - Database stays fast, large files in blob storage
✅ **Cost-optimized** - Expensive DB storage for small data, cheap blob for large
✅ **Gradual migration** - Can change threshold over time
✅ **Transparent to API** - Service layer hides the complexity

### Cons

❌ **More complex** - Logic to decide where to store
❌ **Two code paths** - Must handle both inline and external cases
❌ **Potential bugs** - More complexity = more bugs
❌ **Still need blob storage** - Can't avoid external dependency

### When This Works

- Content size varies widely (some small messages, some large files)
- You want performance but also simplicity for common cases
- You expect to scale but starting small
- **This is what N8N does**

---

## What Does N8N Do?

N8N uses the **hybrid approach**:

```
EXECUTIONS_DATA_BINARY_STORAGE_MODE=default|filesystem|s3
```

- **default**: Stores in database
- **filesystem**: Stores on local disk
- **s3**: Stores in S3

They make it configurable per deployment. Small installations use database, large use S3.

---

## Recommendation for Yew

I recommend **Option 3: Hybrid with smart defaults**

### Strategy

**1. Determine storage based on content type and size:**

| Content Type          | Storage Strategy                 | Reason                                       |
| --------------------- | -------------------------------- | -------------------------------------------- |
| **Email body** (text) | Inline if < 100KB, else external | Most emails are small, JSONB compresses well |
| **Email attachments** | Always external                  | Could be GBs, definitely blob storage        |
| **FTP text files**    | Inline if < 100KB, else external | Small configs inline, large CSVs external    |
| **FTP binary files**  | Always external                  | PDFs, images, videos - blob storage          |
| **Slack messages**    | Always inline                    | Almost always < 10KB                         |
| **API responses**     | Inline if < 100KB, else external | Varies by API                                |

**2. Use a two-field approach:**

```typescript
// Inline content (small stuff)
content: {
  from: "user@example.com",
  subject: "Hello",
  bodyText: "Hi there...",
  // No attachments inline
}

// Metadata with external references
contentMetadata: {
  size: 15432,
  attachments: [
    {
      filename: "report.pdf",
      storageUrl: "s3://bucket/path/to/file",
      size: 5242880,
      mimeType: "application/pdf"
    }
  ]
}
```

**3. Implementation phases:**

**Phase 1 (V1 - Now):**

- Store everything inline for simplicity
- Add `contentSize` field to track growth
- Monitor sizes in production
- Set threshold at 1MB (generous for V1)

**Phase 2 (When needed):**

- Add S3/MinIO integration
- Implement hybrid logic
- Migrate large existing records to external storage
- Lower threshold to 100KB

**Phase 3 (Scale):**

- Make threshold configurable
- Add compression for inline content
- Implement CDN for external files
- Add lifecycle policies (archive old content)

### Why This Approach?

1. **YAGNI** - You Aren't Gonna Need It (yet)
   - Don't build external storage until you need it
   - Most early content will be small
   - Avoid premature optimization

2. **Measure First**
   - With `contentSize` field, you can query: "How many records > 100KB?"
   - Make data-driven decision about when to add external storage
   - Know your actual usage patterns

3. **Easy Migration**
   - Add fields now (nullable): `contentStorageKey`, `isExternalContent`
   - Later, add external storage logic
   - Migrate large records in background job
   - No schema changes needed

4. **Common Case Optimized**
   - Most integration content is small (emails, messages, API responses)
   - Optimize for the 80% case (inline)
   - Handle 20% case (large files) when it becomes a problem

---

## Updated Schema (V1)

```typescript
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @Column({ type: 'uuid' })
  @Index()
  userIntegrationId: string;

  @Column({ type: 'varchar' })
  @Index()
  integrationDomain: string;

  @Column({ type: 'varchar' })
  @Index()
  contentType: string;

  // V1: Store inline (with size limit warning)
  @Column({ type: 'jsonb' })
  content: Record<string, any>;

  @Column({ type: 'jsonb', default: {} })
  contentMetadata: Record<string, any>;

  // Track size for future migration decision
  @Column({ type: 'bigint', nullable: true })
  contentSize: number; // Bytes

  // Future: External storage fields (nullable, not used yet)
  @Column({ type: 'varchar', nullable: true })
  contentStorageKey: string;

  @Column({ type: 'boolean', default: false })
  isExternalContent: boolean;

  @Column({ type: 'varchar', nullable: true })
  contentChecksum: string;

  // ... rest of fields
}
```

### V1 Service Logic

```typescript
async createOne(values: CreateContentInput): Promise<UserIntegrationContent> {
  // Calculate content size for monitoring
  const contentJson = JSON.stringify(values.content);
  const contentSize = Buffer.byteLength(contentJson, 'utf8');

  // V1: Log warning if content is large (but still store inline)
  if (contentSize > 1024 * 1024) { // 1MB
    this.logger.warnWithContext(
      contentLogs.largeContentWarning.replace({
        size: contentSize,
        id: values.userId
      }),
      { module: 'UserIntegrationContentService', method: 'createOne' }
    );
  }

  const entity = this.repository.create({
    ...values,
    content: values.content,
    contentSize,
    isExternalContent: false, // Always false in V1
  });

  return this.toContent(await this.repository.save(entity));
}
```

### Monitoring Query

```sql
-- How many large content records do we have?
SELECT
  integration_domain,
  content_type,
  COUNT(*) as count,
  AVG(content_size) as avg_size,
  MAX(content_size) as max_size
FROM user_integration_content
WHERE content_size > 100000 -- 100KB
GROUP BY integration_domain, content_type
ORDER BY max_size DESC;
```

When this query shows significant numbers, it's time for Phase 2.

---

## Decision Matrix

| Scenario                           | Recommendation                    |
| ---------------------------------- | --------------------------------- |
| **MVP/V1**                         | Everything inline + size tracking |
| **< 10K records**                  | Everything inline                 |
| **10K-100K records, mostly small** | Hybrid (100KB threshold)          |
| **100K+ records**                  | Hybrid (100KB threshold)          |
| **Large files expected**           | Hybrid or all external            |
| **Millions of records**            | All external except tiny content  |

## Summary

**For Yew V1: Start with everything inline**

- Add `contentSize` field to track growth
- Add external storage fields (nullable, unused)
- Log warnings for large content
- Monitor production data
- Migrate to hybrid when data justifies it

This is the pragmatic, YAGNI approach that balances:

- ✅ Simplicity now (single system)
- ✅ Monitoring (size tracking)
- ✅ Future-proof (fields ready for external storage)
- ✅ Data-driven decisions (measure before optimizing)
