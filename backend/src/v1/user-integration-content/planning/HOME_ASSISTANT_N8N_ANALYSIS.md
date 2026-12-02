# How Home Assistant and N8N Structure Their Data

Based on research of both platforms, here's how they handle integration data, execution data, and content storage.

---

## Home Assistant Database Structure

Home Assistant uses **SQLite by default** with a normalized relational schema.

### Core Architecture

**Separation of Concerns**: Home Assistant separates state data from metadata using foreign keys and normalization.

```
states table → states_meta (entity metadata)
             → state_attributes (entity attributes)

events table → event_types (event type definitions)
             → event_data (event parameters)
```

### Key Tables

#### states Table

Stores entity state changes:

- `state_id` (PK)
- `entity_id` - The entity that changed
- `state` - The actual state value (e.g., "on", "off", "23.5")
- `attributes_id` (FK to state_attributes)
- `metadata_id` (FK to states_meta)
- `last_changed_ts` - Timestamp
- `last_updated_ts` - Timestamp

#### state_attributes Table

Stores entity attributes as **serialized data** (likely JSON):

- Maps to various attribute data for entities
- Referenced by multiple state records (normalized)

#### states_meta Table

Maps metadata_id to entity_id:

- `metadata_id` (PK)
- `entity_id` - The entity identifier

#### events Table

Captures system events:

- `event_id` (PK)
- `event_type_id` (FK)
- `time_fired_ts`
- `data_id` (FK to event_data)
- Context tracking (context_id, user_id, parent_id)

#### event_data Table

Stores **serialized event parameters** (likely JSON/JSONB)

#### statistics Tables

Two variants for measurements:

- `statistics` (long-term)
- `statistics_short_term` (5-minute aggregates)

Both contain: `mean`, `min`, `max`, `sum`, `state`
Reference: `statistics_meta` via `metadata_id`

### Key Design Patterns

✅ **Normalization**: Metadata and attributes are normalized to reduce duplication
✅ **Timestamps**: All events/states have timestamp fields for historical queries
✅ **Serialized Flexible Data**: Attributes and event data are serialized (JSON) for flexibility
✅ **Aggregation**: Short-term statistics aggregate raw state changes
✅ **Indexing**: Timestamp fields are indexed for efficient queries

### What We Can Learn

**Home Assistant uses a hybrid approach:**

- Core fields (entity_id, state, timestamps) are **typed columns** for fast queries
- Flexible data (attributes, event data) is **serialized/JSON** for extensibility
- Metadata is **normalized** to avoid duplication

This is essentially **Option 2 from our analysis** - typed columns for common fields, flexible storage for type-specific data.

---

## N8N Database Structure

N8N also uses **SQLite by default** (with PostgreSQL/MySQL support) and **TypeORM** for migrations.

### Core Architecture

**Separation of Execution Metadata from Execution Data**

N8N separates the execution record (metadata) from the actual workflow execution data:

```
execution_entity (metadata: status, timing, workflow reference)
execution_data (actual workflow state and output data at runtime)
```

### Key Tables

#### workflow_entity

Stores workflow definitions:

- Workflow JSON definition
- Workflow settings/configuration
- Active/inactive status

#### credentials_entity

Stores integration credentials:

- **Encrypted JSON data** for auth credentials
- Type identifier (which integration)
- Name and other metadata
- Data is **encrypted at rest** using encryption keys

#### execution_entity

Stores execution metadata:

- `id` (PK)
- `workflowId` (FK to workflow_entity)
- `stoppedAt` - Timestamp
- Execution status (success, failed, running, waiting)
- Timing information

#### execution_data

Stores actual execution data:

- `executionId` (FK)
- **Workflow state at time of execution**
- **Input/output data for each node** (JSON)
- Likely stores large JSON blobs

#### execution_metadata

Custom execution data storage:

- Additional metadata users can attach
- Flexible key-value storage

#### shared_credentials & shared_workflow

User-to-resource mappings:

- Which users have access to which credentials
- Which users have access to which workflows
- Role-based access control

#### webhook_entity

Active webhooks across trigger nodes

#### workflow_history

Previous workflow versions:

- Allows rollback and version tracking

#### workflow_statistics

Execution counts and status summaries:

- Aggregated statistics per workflow

### External Storage for Binary Data

N8N supports **external blob storage** for binary data:

- AWS S3 (officially supported)
- S3-compatible services (Cloudflare R2, Backblaze B2)
- Separates large binary content from database

Configuration:

```
EXECUTIONS_DATA_SAVE_ON_SUCCESS=none
EXECUTIONS_DATA_BINARY_STORAGE_MODE=filesystem
N8N_BINARY_DATA_STORAGE_PATH=/path/to/storage
```

Or for S3:

```
EXECUTIONS_DATA_BINARY_STORAGE_MODE=s3
N8N_BINARY_DATA_S3_BUCKET=bucket-name
N8N_BINARY_DATA_S3_REGION=us-east-1
```

### Execution Pruning

N8N implements **automatic pruning** of old executions:

- Default retention: 336 hours (14 days)
- Configurable via `EXECUTIONS_DATA_MAX_AGE`
- Deletes execution_entity + execution_data + binary data

### Key Design Patterns

✅ **Metadata Separation**: Execution metadata separate from execution data
✅ **Encrypted Credentials**: credentials_entity stores encrypted JSON
✅ **External Binary Storage**: Large files stored outside database
✅ **Versioning**: workflow_history tracks changes
✅ **Aggregation**: workflow_statistics pre-computes summaries
✅ **Lifecycle Management**: Automatic pruning of old data
✅ **Flexible JSON Storage**: Execution data and credentials use JSON for flexibility

### What We Can Learn

**N8N separates concerns more aggressively:**

- **Metadata tables** (execution_entity, credentials_entity) for queries
- **Data tables** (execution_data) for large JSON blobs
- **External storage** (S3) for binary content
- **Encryption** for sensitive credentials
- **Automatic lifecycle management** for old data

This is a combination of:

- **Option 2**: JSON storage for flexible data (credentials, execution data)
- **Option 3**: Blob storage for large binary content

---

## Comparison: Home Assistant vs N8N

| Aspect             | Home Assistant                  | N8N                             |
| ------------------ | ------------------------------- | ------------------------------- |
| **Default DB**     | SQLite                          | SQLite                          |
| **ORM**            | Native Python                   | TypeORM                         |
| **Flexible Data**  | Serialized attributes/events    | JSON/JSONB fields               |
| **Normalization**  | High (separate metadata tables) | Moderate (separate data tables) |
| **Binary Storage** | In database                     | External (S3, filesystem)       |
| **Credentials**    | Integration config in YAML      | Encrypted JSON in database      |
| **Data Lifecycle** | Configurable retention          | Auto-pruning (14 days default)  |
| **Versioning**     | Not primary feature             | workflow_history table          |
| **Statistics**     | Pre-aggregated short/long-term  | Per-workflow summaries          |

---

## Recommendations for Yew user-integration-content

Based on this analysis, here's what we should adopt:

### 1. Follow Option 2 (Single Table with Type-Specific JSONB)

Like both Home Assistant and N8N, use:

- **Typed columns** for common searchable fields (userId, sender, date, status)
- **JSONB field** for type-specific flexible data

```typescript
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  // Common typed columns (like Home Assistant's states table)
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar' })
  @Index()
  sender: string; // Extracted for searching

  @Column({ type: 'varchar' })
  @Index()
  title: string; // Email subject, file name, etc.

  // Flexible type-specific data (like N8N's execution_data)
  @Column({ type: 'jsonb' })
  typeData: Record<string, any>;
}
```

### 2. Add External Blob Storage (Like N8N)

For large content (emails with attachments, large files):

```typescript
@Column({ type: 'jsonb', nullable: true })
typeData: Record<string, any>; // For small content (< 100KB)

@Column({ type: 'varchar', nullable: true })
contentStorageKey: string; // For large content (> 100KB) - S3 reference

@Column({ type: 'boolean', default: false })
isLargeContent: boolean;
```

### 3. Implement Lifecycle Management (Like N8N)

Add automatic pruning of old content:

```typescript
@Column({ type: 'enum', enum: ['active', 'archived', 'deleted'] })
lifecycle: string;

@Column({ type: 'timestamp', nullable: true })
archivedAt: Date;

@Column({ type: 'timestamp', nullable: true })
scheduledDeleteAt: Date;
```

Background job:

- Archive content after 90 days
- Delete archived content after 365 days
- Move to cold storage for compliance

### 4. Separate Metadata from Content (Like N8N)

Consider splitting if content grows large:

```
user_integration_content (metadata for queries)
  ↓
user_integration_content_data (large JSON blobs)
```

This keeps the main table small and fast for queries.

### 5. Add Content Statistics (Like Home Assistant & N8N)

Pre-aggregate common queries:

```typescript
@Entity('user_integration_content_statistics')
export class UserIntegrationContentStatisticsEntity {
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar' })
  integrationDomain: string;

  @Column({ type: 'integer' })
  totalCount: number;

  @Column({ type: 'integer' })
  processedCount: number;

  @Column({ type: 'integer' })
  errorCount: number;

  @Column({ type: 'date' })
  date: Date;
}
```

### 6. Encryption for Sensitive Content (Like N8N)

If content contains sensitive data:

```typescript
@Column({
  type: 'text',
  transformer: {
    to: (value: any) => encrypt(JSON.stringify(value)),
    from: (value: string) => JSON.parse(decrypt(value)),
  },
})
sensitiveTypeData: Record<string, any>;
```

---

## Final Architecture Recommendation

```typescript
@Entity('user_integration_content')
export class UserIntegrationContentEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Foreign keys
  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @Column({ type: 'uuid' })
  @Index()
  userIntegrationId: string;

  @Column({ type: 'varchar' })
  integrationDomain: string;

  // Type and status
  @Column({ type: 'enum', enum: ['email', 'file', 'message', 'event'] })
  @Index()
  contentType: string;

  @Column({ type: 'enum', enum: ['pending', 'processed', 'archived', 'error'] })
  @Index()
  status: string;

  // Searchable extracted fields (like Home Assistant)
  @Column({ type: 'varchar', nullable: true })
  @Index()
  sender: string;

  @Column({ type: 'varchar', nullable: true })
  @Index()
  title: string;

  @Column({ type: 'text', nullable: true })
  searchableText: string; // For full-text search

  @Column({ type: 'bigint', nullable: true })
  size: number;

  // Flexible storage (like N8N)
  @Column({ type: 'jsonb', nullable: true })
  typeData: Record<string, any>; // For small content

  @Column({ type: 'varchar', nullable: true })
  contentStorageKey: string; // For large content (S3)

  @Column({ type: 'boolean', default: false })
  isLargeContent: boolean;

  // External system tracking
  @Column({ type: 'varchar', nullable: true })
  @Index()
  externalId: string;

  @Column({ type: 'timestamp', nullable: true })
  @Index()
  externalTimestamp: Date;

  // Lifecycle management (like N8N)
  @Column({ type: 'timestamp' })
  retrievedAt: Date;

  @Column({
    type: 'enum',
    enum: ['active', 'archived', 'deleted'],
    default: 'active',
  })
  lifecycle: string;

  @Column({ type: 'timestamp', nullable: true })
  scheduledDeleteAt: Date;

  // Standard timestamps
  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt: Date;
}
```

### TypeScript Interfaces for Type-Specific Data

```typescript
export interface EmailTypeData {
  from: string;
  to: string;
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  headers: Record<string, string>;
  attachments?: Array<{
    filename: string;
    storageUrl: string;
    size: number;
    mimeType: string;
  }>;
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
  message: string;
  mentions?: string[];
  attachments?: any[];
  threadId?: string;
}
```

This design combines the best of both Home Assistant (typed columns for common fields) and N8N (flexible JSON storage + external blob storage + lifecycle management).
