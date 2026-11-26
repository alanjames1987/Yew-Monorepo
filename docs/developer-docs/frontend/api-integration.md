# API Integration

How to communicate with the Yew Search backend API from the frontend.

## Backend URL Configuration

The backend URL is configured in `src/lib/config.ts`:

```typescript
import { config } from '$lib/config';

// Use in API calls
const url = `${config.BACKEND_URL}/v1/search/results`;
```

`config.BACKEND_URL` comes from `window.APP_CONFIG`, which `public/config.js` sets (copy it from `public/config.example.js`, which points at the backend's default port, `http://localhost:8443`). Without `config.js`, `config.ts` falls back to `http://localhost:3000`, which isn't the backend's default port. In the Docker image, `entrypoint.sh` writes `config.js` from the `BACKEND_URL` environment variable. See [Getting Started](./getting-started.md).

## Authentication

Don't call `fetch()` directly for authenticated requests - use the `authenticatedFetch()` wrapper from `$lib/api.ts`. It always sends `credentials: 'include'`, and on a `401`/`403` it re-validates the session against `GET /v1/user-session/me`: if the session is actually invalid it clears auth state and redirects to `/login`, otherwise it passes the response through (a `403` with a valid session is a permissions issue, not an auth one, and the caller handles it).

```typescript
import { authenticatedFetch } from '$lib/api';
import { config } from '$lib/config';

const response = await authenticatedFetch(`${config.BACKEND_URL}/v1/user`, {
  method: 'GET',
  headers: { 'Content-Type': 'application/json' },
});
```

This is what `search.svelte`, `user-integration.svelte`, `user-integration-by-id.svelte`, and every other authenticated route actually use today - it replaced a hand-rolled `fetch()` + manual `credentials: 'include'` + manual 403-redirect pattern everywhere.

## Common Patterns

### Simple GET Request

From `search-query.svelte`:

```typescript
const response = await authenticatedFetch(
  `${config.BACKEND_URL}/v1/search-query/${encodeURIComponent(id)}`,
  { method: 'GET', headers: { 'Content-Type': 'application/json' } },
);

if (!response.ok) {
  throw new Error('Failed to fetch search query');
}

const data = await response.json();
```

Search itself is two calls: `POST /v1/search-query` saves the search and
returns its id, then `GET /v1/search/results?searchQueryId=...` fetches a
page (see `startNewSearch`/`fetchResults` in `search.svelte`).

### Paginated GET Request

From `user-integration.svelte`:

```typescript
const skip = (currentPage - 1) * itemsPerPage;
const response = await authenticatedFetch(
  `${config.BACKEND_URL}/v1/user-integration?skip=${skip}&limit=${itemsPerPage}`,
  { method: 'GET', headers: { 'Content-Type': 'application/json' } },
);

const data = await response.json();
const items = data.results;
const totalPages = Math.ceil(data.pagination.total / itemsPerPage);
```

### Multiple Parallel API Calls

From `user-integration-by-id.svelte`:

```typescript
const [userIntegrationResponse, integrationResponse, contentResponse] = await Promise.all([
  authenticatedFetch(`${config.BACKEND_URL}/v1/user-integration/${id}`, {
    method: 'GET',
  }),
  authenticatedFetch(`${config.BACKEND_URL}/v1/integration/${domain}`, {
    method: 'GET',
  }),
  authenticatedFetch(`${config.BACKEND_URL}/v1/user-integration-content?...`, {
    method: 'GET',
  }),
]);
```

### DELETE Request with Confirmation

From `user-integration.svelte`:

```typescript
const response = await authenticatedFetch(
  `${config.BACKEND_URL}/v1/user-integration/${integrationId}`,
  { method: 'DELETE' },
);

if (response.ok) {
  toast.success('Success', {
    description: 'Integration removed successfully',
  });
  // Update UI
} else {
  toast.error('Error', {
    description: 'Failed to remove integration. Please try again.',
  });
}
```

## Error Handling

`authenticatedFetch()` already handles the 401/403-means-session-expired case (see Authentication above) - you don't need to redirect to login yourself. Handle everything else with a normal try-catch:

```typescript
try {
  const response = await authenticatedFetch(`${config.BACKEND_URL}/v1/...`);

  if (!response.ok) {
    throw new Error('API request failed');
  }

  const data = await response.json();
  // Handle success
} catch (error) {
  console.error('Failed to fetch data:', error);
  toast.error('Error', {
    description: 'Failed to load data. Please try again.',
  });
}
```

## TypeScript Interfaces

Define interfaces for API responses:

```typescript
// Matches UserIntegrationResult in backend/src/v1/user-integration/dto/response.dto.ts
interface UserIntegration {
  id: string;
  userId: string;
  integrationDomain: string;
  name: string | null;
  config: Record<string, any>;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  syncState: Record<string, any>;
  syncStatus: 'active' | 'paused' | 'error' | 'reauth_required';
  pollIntervalMinutes: number;
  createdAt: string;
  updatedAt: string;
}

// Every readMany endpoint returns this shape (BaseManyResponseDTO)
interface ReadManyResponse<T> {
  query: Record<string, any>; // The query parameters the backend applied
  pagination: {
    total: number;
  };
  results: T[];
}
```

## Query Parameter Construction

### Simple

```typescript
const id = encodeURIComponent(searchQueryId);
const url = `${config.BACKEND_URL}/v1/search/results?searchQueryId=${id}`;
```

### Multiple Parameters

```typescript
const apiUrl = new URL(`${config.BACKEND_URL}/v1/search/results`);
apiUrl.searchParams.set('searchQueryId', searchQueryId);
apiUrl.searchParams.set('skip', skip.toString());
apiUrl.searchParams.set('limit', limit.toString());

const response = await authenticatedFetch(apiUrl.toString(), {
  method: 'GET',
});
```

### Array Parameters

```typescript
// From user-integration.svelte: fetch the manifests for the integration
// domains the user has
const domains = ['gmail', 'ftp'];
const domainsQuery = domains
  .map((d) => `inDomains[]=${encodeURIComponent(d)}`)
  .join('&');

const url = `${config.BACKEND_URL}/v1/integration?${domainsQuery}`;
```

## Streaming Responses

The search summary and the agent answer stream over server-sent events. Use `EventSource` with `withCredentials: true` so the session cookie is sent (`authenticatedFetch` doesn't apply here). From `search.svelte`:

```typescript
const apiUrl = new URL(`${config.BACKEND_URL}/v1/search/rag`);
apiUrl.searchParams.set('searchQueryId', currentSearchQueryId);

summaryEventSource = new EventSource(apiUrl.toString(), {
  withCredentials: true,
});
```

The agent uses `/v1/search/agent` the same way. `search.svelte` closes the open `EventSource` before starting a new search or resetting to an empty one, so an old stream never writes into a new search.

## Loading States

```typescript
let isLoading = $state(false);

async function fetchData() {
  isLoading = true;

  try {
    const response = await authenticatedFetch(`${config.BACKEND_URL}/v1/...`);
    const data = await response.json();
    // Handle data
  } finally {
    isLoading = false; // Always reset loading state
  }
}
```

## Best Practices

1. **Use `authenticatedFetch()`**, not raw `fetch()`, for authenticated requests
2. **Use TypeScript interfaces** for all API responses
3. **Handle errors gracefully** with try-catch and user feedback
4. **Show loading states** during API calls
5. **Encode query parameters** with `encodeURIComponent()`
6. **Reset loading states** in `finally` blocks
7. **Use toast notifications** for user feedback on success/error
