# Search

The search module provides full-text search across user integration content and records search queries for analytics. It consists of two main components: the search service (performs searches) and the search-query service (records what users searched for).

## Design Philosophy

Following patterns from **Home Assistant** and **N8N**, we use:
- **PostgreSQL full-text search** - Built-in pg_trgm and ts_vector capabilities
- **Query recording** - Track what users search for (analytics and history)
- **User-scoped results** - Users only see their own content
- **Relevance ranking** - Results ordered by ts_rank + date

## Architecture

### SearchService

Performs full-text searches against `user_integration_content` table using PostgreSQL's full-text search capabilities.

**What it searches:**
- Content from all user integrations (Gmail, Slack, FTP, etc.)
- Uses the `searchable_text` field generated during content ingestion
- Each integration defines how to convert content to searchable text

**How it works:**
1. User submits search query
2. Query is recorded in `search_query` table (for analytics)
3. Full-text search runs against `user_integration_content.searchable_text`
4. Results ranked by relevance + date
5. Results returned with pagination

### SearchQueryService

Records search queries for analytics and potential result caching.

**What it stores:**
- Complete query object (search term, filters, pagination)
- User ID (who searched)
- Timestamp (when they searched)

**Why it's useful:**
- Analytics: What are users searching for?
- Popular searches: Identify common queries
- Search history: Show user their recent searches
- Future: Cache results for common queries

## Search Schema (search_query table)

| Field          | Type      | Indexed | Description                                      |
| -------------- | --------- | ------- | ------------------------------------------------ |
| **id**         | UUID      | ✅ PK   | Unique record identifier                         |
| **user_id**    | UUID      | ✅ FK   | References the user who performed the search     |
| **query**      | JSONB     | ❌      | Complete query object (q, filters, pagination)   |
| **created_at** | timestamp | ✅      | When the search was performed                    |

## Example Search Query Record

```json
{
  "id": "sq_123",
  "userId": "user_456",
  "query": {
    "q": "meeting notes",
    "createdAtFrom": null,
    "createdAtTo": null,
    "inUserIntegrationIds": ["ui_123"],
    "ninUserIntegrationIds": null,
    "skip": 0,
    "limit": 10
  },
  "createdAt": "2025-10-10T10:30:00Z"
}
```

## Search API

### Endpoint

```
GET /v1/search?q=meeting+notes&skip=0&limit=10
```

### Query Parameters

| Parameter                 | Type     | Required | Description                                           |
| ------------------------- | -------- | -------- | ----------------------------------------------------- |
| **q**                     | string   | ✅       | Search query string (1-500 characters)                |
| **skip**                  | number   | ❌       | Number of results to skip (pagination)                |
| **limit**                 | number   | ❌       | Max results to return (default: 10, max: 100)         |
| **createdAtFrom**         | datetime | ❌       | Filter: content created after this date               |
| **createdAtTo**           | datetime | ❌       | Filter: content created before this date              |
| **inUserIntegrationIds**  | array    | ❌       | Filter: only search these integrations                |
| **ninUserIntegrationIds** | array    | ❌       | Filter: exclude these integrations from search        |

### Response

```json
{
  "query": {
    "q": "meeting notes",
    "skip": 0,
    "limit": 10
  },
  "pagination": {
    "total": 45
  },
  "results": [
    {
      "id": "content_123",
      "userId": "user_456",
      "userIntegrationId": "ui_789",
      "integrationDomain": "gmail",
      "content": {
        "from": "boss@example.com",
        "subject": "Q4 Meeting Notes",
        "bodyText": "Here are the notes from our Q4 planning meeting..."
      },
      "contentSize": 2543,
      "externalId": "18a4b5c6d7e8f9",
      "externalTimestamp": "2025-10-10T09:30:00Z",
      "searchableText": "Q4 Meeting Notes boss@example.com Here are the notes from our Q4 planning meeting...",
      "createdAt": "2025-10-10T10:00:00Z",
      "updatedAt": "2025-10-10T10:00:00Z"
    }
  ]
}
```

## Full-Text Search Implementation

### PostgreSQL Configuration

Uses PostgreSQL's built-in full-text search capabilities:

```sql
-- Search using ts_vector and plainto_tsquery
WHERE to_tsvector('english', content.searchable_text)
  @@ plainto_tsquery('english', :query)

-- Order by relevance
ORDER BY ts_rank(
  to_tsvector('english', content.searchable_text),
  plainto_tsquery('english', :query)
) DESC
```

### Ranking Strategy

Results are ranked by:
1. **ts_rank** - How well the content matches the query (PostgreSQL built-in)
2. **external_timestamp** - Newer content ranked higher

```typescript
queryBuilder.orderBy(
  "ts_rank(to_tsvector('english', content.searchable_text), plainto_tsquery('english', :query))",
  'DESC',
);
queryBuilder.addOrderBy('content.external_timestamp', 'DESC');
```

### Searchable Text Generation

Each integration defines how to convert content to searchable text:

**Gmail Example:**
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

**Slack Example:**
```typescript
toSearchableText(content): string {
  return [
    content.channelName,
    content.senderName,
    content.message,
  ].filter(Boolean).join(' ');
}
```

**FTP Example:**
```typescript
toSearchableText(content): string {
  return [
    content.filename,
    content.filepath,
    content.preview, // First 1000 chars of file
  ].filter(Boolean).join(' ');
}
```

## Search Filters

### Date Range Filter

Filter content by external timestamp (when it was created in the external system):

```
GET /v1/search?q=invoice&createdAtFrom=2025-10-01&createdAtTo=2025-10-31
```

```sql
WHERE content.external_timestamp >= :from
AND content.external_timestamp <= :to
```

### Integration Filter (Include)

Only search specific integrations:

```
GET /v1/search?q=meeting&inUserIntegrationIds[]=ui_123&inUserIntegrationIds[]=ui_456
```

```sql
WHERE content.user_integration_id IN (:...inUserIntegrationIds)
```

### Integration Filter (Exclude)

Exclude specific integrations from search:

```
GET /v1/search?q=notes&ninUserIntegrationIds[]=ui_789
```

```sql
WHERE content.user_integration_id NOT IN (:...ninUserIntegrationIds)
```

## Security

### User Scoping

All searches are automatically scoped to the authenticated user:

```typescript
queryBuilder.where('content.userId = :userId', { userId });
```

**This ensures:**
- Users only see their own content
- No cross-user data leakage
- Enforced at database query level

### Input Validation

Search query is validated:

```typescript
@MinLength(1)
@MaxLength(500)
public q: string;
```

**This prevents:**
- Empty searches
- Excessively long queries (potential DoS)
- Invalid input

## Query Patterns

```sql
-- Basic full-text search
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND to_tsvector('english', searchable_text) @@ plainto_tsquery('english', 'meeting notes')
ORDER BY ts_rank(to_tsvector('english', searchable_text), plainto_tsquery('english', 'meeting notes')) DESC
LIMIT 10;

-- Search with date range
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND to_tsvector('english', searchable_text) @@ plainto_tsquery('english', 'invoice')
AND external_timestamp >= '2025-10-01'
AND external_timestamp <= '2025-10-31'
ORDER BY ts_rank(...) DESC, external_timestamp DESC
LIMIT 10;

-- Search specific integrations
SELECT * FROM user_integration_content
WHERE user_id = 'user_123'
AND user_integration_id IN ('ui_123', 'ui_456')
AND to_tsvector('english', searchable_text) @@ plainto_tsquery('english', 'report')
ORDER BY ts_rank(...) DESC, external_timestamp DESC
LIMIT 10;

-- Get popular searches (analytics)
SELECT
  query->>'q' as search_term,
  COUNT(*) as search_count
FROM search_query
WHERE created_at > NOW() - INTERVAL '30 days'
GROUP BY query->>'q'
ORDER BY search_count DESC
LIMIT 20;

-- Get user's recent searches
SELECT
  query->>'q' as search_term,
  created_at
FROM search_query
WHERE user_id = 'user_123'
ORDER BY created_at DESC
LIMIT 10;
```

## Service Methods

### SearchService.search

Perform full-text search across user content.

**Input:**
```typescript
{
  q: string;
  createdAtFrom?: Date;
  createdAtTo?: Date;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  skip?: number;
  limit?: number;
}
```

**Returns:**
```typescript
{
  total: number;
  results: UserIntegrationContent[];
}
```

### SearchQueryService.createOne

Record a search query for analytics.

**Input:**
```typescript
{
  userId: string;
  query: Record<string, any>;  // Complete query object
}
```

**Returns:** SearchQuery entity

## Analytics Use Cases

### Popular Searches

Identify what users are searching for most:

```sql
SELECT
  query->>'q' as term,
  COUNT(*) as count,
  COUNT(DISTINCT user_id) as unique_users
FROM search_query
WHERE created_at > NOW() - INTERVAL '30 days'
GROUP BY query->>'q'
ORDER BY count DESC
LIMIT 20;
```

### Search Volume Over Time

Track search activity:

```sql
SELECT
  DATE_TRUNC('day', created_at) as date,
  COUNT(*) as searches
FROM search_query
WHERE created_at > NOW() - INTERVAL '30 days'
GROUP BY DATE_TRUNC('day', created_at)
ORDER BY date ASC;
```

### User Search History

Show user their recent searches:

```sql
SELECT DISTINCT
  query->>'q' as term,
  MAX(created_at) as last_searched
FROM search_query
WHERE user_id = 'user_123'
GROUP BY query->>'q'
ORDER BY last_searched DESC
LIMIT 10;
```

## Future Enhancements

### Result Caching

Cache results for common queries:
- Store results in a cache with TTL
- Key: `search:${hash(query)}`
- Invalidate when new content added

### Search Suggestions

Auto-complete based on popular searches:
- Query `search_query` table for terms starting with user input
- Return top 10 most common completions

### Elasticsearch Migration

When needed (Phase 3):
- Set up Elasticsearch cluster
- Index content on creation/update
- Keep PostgreSQL as source of truth
- Use Elasticsearch for search only

## Performance

### Current (V1 - PostgreSQL)

- **Indexed fields:** `userId`, `userIntegrationId`, `externalTimestamp`, `externalId`
- **Full-text search:** PostgreSQL ts_vector (good for < 1M records)
- **Query time:** 50-200ms for typical queries
- **Scalability:** Works well up to 1-10M content records

### Future (Elasticsearch)

When content exceeds 10M records:
- **Query time:** 10-50ms for complex queries
- **Scalability:** Handles billions of records
- **Features:** Faceted search, aggregations, fuzzy matching

## Relations

**SearchQuery → User:**
- Many search queries belong to one user

**Search results come from:**
- UserIntegrationContent table (existing records)

## API Endpoints

- `GET /v1/search` - Perform full-text search

## Notes

- Search queries are recorded for every search (analytics)
- Results are always scoped to the authenticated user
- PostgreSQL full-text search is used (V1)
- Elasticsearch may be added in future (Phase 3)
- Search query table can be used for result caching
- Integration classes define how content becomes searchable
