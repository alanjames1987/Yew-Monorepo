# Content Storage Architecture Options

## Problem Statement

The `content` field being completely open-ended (any JSON structure) creates several challenges:

- **Querying**: Hard to query specific fields across different content types
- **Validation**: Difficult to enforce data integrity
- **Performance**: Large JSON blobs can be slow to query and index
- **Type Safety**: No compile-time or runtime guarantees about structure
- **Migrations**: Schema changes are harder to track and apply

---

## Option 1: Polymorphic Tables (Separate Tables per Content Type)

Create separate tables for each content type, with a base table for common fields.

### Schema

```typescript
// Base table - stores common fields
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  userIntegrationId: string;

  @Column({ type: 'varchar' })
  integrationDomain: string;

  @Column({ type: 'enum', enum: ['email', 'file', 'message', 'event'] })
  contentType: string;

  @Column({ type: 'varchar', nullable: true })
  externalId: string;

  @Column({ type: 'timestamp', nullable: true })
  externalTimestamp: Date;

  @Column({ type: 'timestamp' })
  retrievedAt: Date;

  @Column({ type: 'enum', enum: ['pending', 'processed', 'archived', 'error'] })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

// Email-specific table
@Entity('user_integration_content_email')
export class EmailContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  contentId: string; // References user_integration_content.id

  @Column({ type: 'varchar' })
  from: string;

  @Column({ type: 'varchar' })
  to: string;

  @Column({ type: 'varchar', nullable: true })
  subject: string;

  @Column({ type: 'text', nullable: true })
  bodyText: string;

  @Column({ type: 'text', nullable: true })
  bodyHtml: string;

  @Column({ type: 'jsonb', default: [] })
  attachments: Array<{ filename: string; storageUrl: string; size: number }>;

  @Column({ type: 'jsonb', default: {} })
  headers: Record<string, string>;
}

// File-specific table
@Entity('user_integration_content_file')
export class FileContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  contentId: string;

  @Column({ type: 'varchar' })
  filename: string;

  @Column({ type: 'varchar' })
  filepath: string;

  @Column({ type: 'varchar' })
  storageUrl: string;

  @Column({ type: 'varchar' })
  mimeType: string;

  @Column({ type: 'bigint' })
  size: number;

  @Column({ type: 'varchar', nullable: true })
  checksum: string;
}

// Message-specific table (Slack, Teams, etc.)
@Entity('user_integration_content_message')
export class MessageContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  contentId: string;

  @Column({ type: 'varchar' })
  channelId: string;

  @Column({ type: 'varchar' })
  channelName: string;

  @Column({ type: 'varchar' })
  sender: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'jsonb', default: [] })
  attachments: any[];

  @Column({ type: 'jsonb', default: [] })
  mentions: string[];
}
```

### Pros

✅ **Type Safety**: Each content type has well-defined schema
✅ **Queryability**: Can query email-specific fields directly (e.g., "find emails from sender@example.com")
✅ **Performance**: Proper indexes on typed columns
✅ **Validation**: TypeORM validates structure at runtime
✅ **Clear Migrations**: Schema changes are tracked per table

### Cons

❌ **Complexity**: More tables to manage
❌ **Joins**: Need to join base table + type table for full content
❌ **Rigidity**: Adding new content types requires new tables/migrations
❌ **Code Duplication**: Similar CRUD logic per content type

### When to Use

- You have a **limited, known set of content types** (5-10 types)
- Each content type has **significantly different fields**
- You need to **query content-specific fields frequently**
- Type safety and data integrity are critical

---

## Option 2: Single Table with Type-Specific JSONB Extensions

One table with common typed columns + a flexible JSONB field for type-specific data.

### Schema

```typescript
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  userIntegrationId: string;

  @Column({ type: 'varchar' })
  integrationDomain: string;

  @Column({ type: 'enum', enum: ['email', 'file', 'message', 'event'] })
  contentType: string;

  // Common searchable fields (extracted from type-specific data)
  @Column({ type: 'varchar', nullable: true })
  @Index()
  sender: string; // For emails, sender; for messages, author; for files, uploader

  @Column({ type: 'varchar', nullable: true })
  @Index()
  title: string; // Email subject, file name, message thread

  @Column({ type: 'text', nullable: true })
  textContent: string; // Searchable text content (email body, message text, file content)

  @Column({ type: 'bigint', nullable: true })
  size: number; // File size, email size, etc.

  // Type-specific data stored as JSONB
  @Column({ type: 'jsonb' })
  typeData: Record<string, any>;

  // Common metadata
  @Column({ type: 'varchar', nullable: true })
  externalId: string;

  @Column({ type: 'timestamp', nullable: true })
  externalTimestamp: Date;

  @Column({ type: 'timestamp' })
  retrievedAt: Date;

  @Column({ type: 'enum', enum: ['pending', 'processed', 'archived', 'error'] })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

// TypeScript interfaces for type-specific data
export interface EmailTypeData {
  from: string;
  to: string;
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyHtml?: string;
  headers: Record<string, string>;
  attachments: Array<{ filename: string; storageUrl: string; size: number }>;
}

export interface FileTypeData {
  filename: string;
  filepath: string;
  storageUrl: string;
  mimeType: string;
  checksum?: string;
}

export interface MessageTypeData {
  channelId: string;
  channelName: string;
  sender: string;
  mentions: string[];
  attachments: any[];
  threadId?: string;
}
```

### Example Usage

```typescript
// Creating an email record
const emailContent = new UserIntegrationContentEntity();
emailContent.userId = 'user_123';
emailContent.contentType = 'email';
emailContent.sender = 'sender@example.com';
emailContent.title = 'Project Update';
emailContent.textContent = 'Here is the latest update...';
emailContent.typeData = {
  from: 'sender@example.com',
  to: 'user@example.com',
  subject: 'Project Update',
  bodyHtml: '<html>...</html>',
  headers: { 'Message-ID': '<123@example.com>' },
  attachments: [
    { filename: 'report.pdf', storageUrl: 's3://...', size: 15432 },
  ],
} as EmailTypeData;

// Querying
const emails = await repository.find({
  where: {
    contentType: 'email',
    sender: 'sender@example.com', // Can query common fields
  },
});

// For type-specific queries, use JSONB operators
const emailsWithAttachments = await repository
  .createQueryBuilder('content')
  .where("content.typeData->>'attachments' IS NOT NULL")
  .andWhere("jsonb_array_length(content.typeData->'attachments') > 0")
  .getMany();
```

### Pros

✅ **Balance**: Combines structure (common fields) with flexibility (typeData)
✅ **Single Table**: Simpler schema, easier to query across all content
✅ **Extensibility**: New content types don't require migrations
✅ **Performance**: Common searchable fields are indexed columns
✅ **Type Hints**: TypeScript interfaces provide compile-time checking

### Cons

❌ **Partial Type Safety**: typeData is still JSONB (validated at app layer, not DB)
❌ **JSONB Queries**: Querying type-specific fields requires JSONB syntax
❌ **Duplication**: Common fields (sender, title) duplicated from typeData
❌ **Validation Logic**: Need custom validation per content type

### When to Use

- You have **many different content types** (10+)
- Most queries are on **common fields** (sender, date, status)
- Occasional queries on **type-specific fields** are acceptable with JSONB syntax
- You want **flexibility for future content types** without migrations

---

## Option 3: Content References with Separate Blob Storage

Store metadata in database, actual content in blob storage (S3, MinIO, etc.).

### Schema

```typescript
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  userIntegrationId: string;

  @Column({ type: 'varchar' })
  integrationDomain: string;

  @Column({ type: 'enum', enum: ['email', 'file', 'message', 'event'] })
  contentType: string;

  // Searchable metadata extracted from content
  @Column({ type: 'jsonb' })
  metadata: {
    sender?: string;
    subject?: string;
    filename?: string;
    size?: number;
    mimeType?: string;
    [key: string]: any;
  };

  // Reference to actual content in blob storage
  @Column({ type: 'varchar' })
  contentStorageKey: string; // e.g., "s3://bucket/user_123/content_456.json"

  @Column({ type: 'varchar', nullable: true })
  contentChecksum: string; // For verification

  @Column({ type: 'bigint', nullable: true })
  contentSize: number;

  // Search index (optional - for full-text search)
  @Column({ type: 'text', nullable: true })
  searchableText: string;

  @Column({ type: 'varchar', nullable: true })
  externalId: string;

  @Column({ type: 'timestamp', nullable: true })
  externalTimestamp: Date;

  @Column({ type: 'timestamp' })
  retrievedAt: Date;

  @Column({ type: 'enum', enum: ['pending', 'processed', 'archived', 'error'] })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
```

### Service Layer

```typescript
@Injectable()
export class UserIntegrationContentService {
  constructor(
    @InjectRepository(UserIntegrationContentEntity)
    private readonly repository: Repository<UserIntegrationContentEntity>,
    private readonly storageService: StorageService, // S3, MinIO, etc.
  ) {}

  async createEmailContent(
    userId: string,
    emailData: any,
  ): Promise<UserIntegrationContent> {
    // Store full content in blob storage
    const storageKey = `users/${userId}/content/${uuid()}.json`;
    await this.storageService.upload(storageKey, JSON.stringify(emailData));

    // Extract searchable metadata
    const metadata = {
      from: emailData.from,
      to: emailData.to,
      subject: emailData.subject,
      hasAttachments: emailData.attachments?.length > 0,
    };

    // Create database record with reference
    const entity = this.repository.create({
      userId,
      contentType: 'email',
      contentStorageKey: storageKey,
      metadata,
      searchableText: `${emailData.subject} ${emailData.bodyText}`,
      status: 'processed',
    });

    return this.toContent(await this.repository.save(entity));
  }

  async readOneWithContent(
    id: string,
  ): Promise<UserIntegrationContentWithFullData> {
    const entity = await this.repository.findOne({ where: { id } });
    if (!entity) {
      throw new ContentNotFoundError(id);
    }

    // Fetch actual content from blob storage
    const contentJson = await this.storageService.download(
      entity.contentStorageKey,
    );
    const fullContent = JSON.parse(contentJson);

    return {
      ...this.toContent(entity),
      fullContent,
    };
  }
}
```

### Pros

✅ **Scalability**: Database stays small, large content in blob storage
✅ **Performance**: Metadata queries are fast (small rows)
✅ **Cost**: Blob storage is cheaper than database storage
✅ **Flexibility**: Content structure can be anything (JSON, XML, binary)
✅ **Archival**: Easy to move old content to cold storage
✅ **Backup**: Can backup blob storage separately

### Cons

❌ **Two Systems**: Need to manage database + blob storage
❌ **Latency**: Retrieving full content requires extra network call
❌ **Consistency**: Metadata can drift from actual content
❌ **Complexity**: More infrastructure to manage
❌ **Querying Content**: Can't query fields inside blob content directly

### When to Use

- Content is **large** (emails with attachments, files, large messages)
- You primarily query **metadata**, rarely need full content
- **Cost** is a concern (blob storage is cheaper)
- You need **archival/lifecycle management** (move old content to cold storage)
- You have **many millions of content records**

---

## Option 4: Content Schema Registry with Validation

Define schemas for each content type and validate at runtime.

### Schema

```typescript
// Same as Option 2, but with schema validation
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  // ... same fields as Option 2 ...

  @Column({ type: 'jsonb' })
  content: Record<string, any>;

  @Column({ type: 'varchar' })
  contentSchemaVersion: string; // e.g., "email-v1", "file-v2"
}
```

### Content Type Registry

```typescript
// content-type-registry.ts
import Ajv, { JSONSchemaType } from 'ajv';

const ajv = new Ajv();

// Define schemas for each content type
const emailSchemaV1: JSONSchemaType<EmailContent> = {
  type: 'object',
  properties: {
    from: { type: 'string', format: 'email' },
    to: { type: 'string', format: 'email' },
    subject: { type: 'string' },
    bodyText: { type: 'string', nullable: true },
    bodyHtml: { type: 'string', nullable: true },
    attachments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          filename: { type: 'string' },
          storageUrl: { type: 'string' },
          size: { type: 'number' },
        },
        required: ['filename', 'storageUrl', 'size'],
      },
    },
  },
  required: ['from', 'to', 'subject'],
  additionalProperties: true,
};

const fileSchemaV1: JSONSchemaType<FileContent> = {
  type: 'object',
  properties: {
    filename: { type: 'string' },
    filepath: { type: 'string' },
    storageUrl: { type: 'string' },
    mimeType: { type: 'string' },
    size: { type: 'number' },
    checksum: { type: 'string', nullable: true },
  },
  required: ['filename', 'filepath', 'storageUrl', 'mimeType', 'size'],
  additionalProperties: false,
};

// Registry
export class ContentSchemaRegistry {
  private schemas = new Map<string, any>();
  private validators = new Map<string, any>();

  constructor() {
    this.registerSchema('email-v1', emailSchemaV1);
    this.registerSchema('file-v1', fileSchemaV1);
  }

  registerSchema(version: string, schema: JSONSchemaType<any>) {
    this.schemas.set(version, schema);
    this.validators.set(version, ajv.compile(schema));
  }

  validate(
    schemaVersion: string,
    content: any,
  ): { valid: boolean; errors?: any[] } {
    const validator = this.validators.get(schemaVersion);
    if (!validator) {
      throw new Error(`Unknown schema version: ${schemaVersion}`);
    }

    const valid = validator(content);
    return {
      valid,
      errors: validator.errors || undefined,
    };
  }

  getSchema(version: string) {
    return this.schemas.get(version);
  }
}
```

### Service with Validation

```typescript
@Injectable()
export class UserIntegrationContentService {
  constructor(
    private readonly repository: Repository<UserIntegrationContentEntity>,
    private readonly schemaRegistry: ContentSchemaRegistry,
  ) {}

  async createOne(values: CreateContentInput): Promise<UserIntegrationContent> {
    // Validate content against schema
    const schemaVersion = `${values.contentType}-v1`;
    const validation = this.schemaRegistry.validate(
      schemaVersion,
      values.content,
    );

    if (!validation.valid) {
      throw new ContentValidationError(schemaVersion, validation.errors);
    }

    const entity = this.repository.create({
      ...values,
      contentSchemaVersion: schemaVersion,
    });

    return this.toContent(await this.repository.save(entity));
  }
}
```

### Pros

✅ **Runtime Validation**: Content is validated against schemas before saving
✅ **Versioning**: Schema versions support migrations and evolution
✅ **Documentation**: Schemas serve as documentation for content structure
✅ **Type Safety**: TypeScript types generated from schemas
✅ **Flexibility**: Still uses JSONB for storage, but with validation
✅ **Migration Path**: Old schema versions coexist with new ones

### Cons

❌ **Complexity**: Need to maintain schema registry
❌ **Performance**: Validation adds overhead
❌ **JSONB Limitations**: Still can't query deeply nested fields easily
❌ **Schema Management**: Need to version and migrate schemas

### When to Use

- You want **flexibility of JSONB** with **guarantees of validation**
- You expect **content structure to evolve** over time
- You need **documentation** of what each content type contains
- Runtime validation is acceptable trade-off for data integrity

---

## Recommendation

**For Yew, I recommend Option 2: Single Table with Type-Specific JSONB Extensions**

### Why?

1. **Unknown Content Types**: You're building an integration platform - content types will grow over time (email, FTP, Slack, Teams, Google Drive, etc.). Option 2 handles this without constant migrations.

2. **Query Patterns**: Most queries will be:
   - "Show me all content for user X"
   - "Show me all emails from sender Y"
   - "Show me all content from integration Z"

   These are all on common indexed fields, not type-specific fields.

3. **Balance**: You get type safety in TypeScript (interfaces) + flexibility in storage (JSONB).

4. **Low Complexity**: Single table, standard CRUD operations, optional JSONB queries when needed.

5. **Future-Proof**: If you later need Option 1 (separate tables) or Option 3 (blob storage), you can migrate. Starting with Option 2 gives you data to inform that decision.

### Hybrid Approach

Start with **Option 2**, then add **Option 3** (blob storage) for large content:

```typescript
@Column({ type: 'jsonb', nullable: true })
typeData: Record<string, any>; // For small content (< 100KB)

@Column({ type: 'varchar', nullable: true })
contentStorageKey: string; // For large content (> 100KB)

@Column({ type: 'boolean', default: false })
isLargeContent: boolean; // Flag to determine where content lives
```

This gives you best of both worlds: fast queries for small content, scalability for large content.
