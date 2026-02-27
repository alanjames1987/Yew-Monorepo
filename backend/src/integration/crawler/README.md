# Crawler Integration

Static HTML crawler integration.

## Behavior

- Starts from `seedUrl`.
- Crawls same-host links only (no subdomains).
- Uses canonical URL as task output `id` for idempotency.
- Persists both 2xx and non-2xx outputs when `id` is present.

## Limits

- No JavaScript rendering.
- Traversal bounded by `maxDepth`.
