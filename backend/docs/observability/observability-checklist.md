# Observability Metrics Checklist

This document outlines what metrics you should be observing across different layers of your application.

## Overview

Metrics fall into several categories:
1. **HTTP/API Layer** - Request/response metrics (automated by MetricsInterceptor)
2. **Business Layer** - Domain-specific operations
3. **Service Layer** - Internal service performance
4. **Data Layer** - Database and cache operations
5. **Infrastructure Layer** - System resources and health
6. **Integration Layer** - External services and queues
7. **Error Layer** - Error tracking and patterns

---

## 1. HTTP/API Layer Metrics (Automated)

✅ **Already implemented via MetricsInterceptor**

### Request Metrics
- `http_requests_total` - Total requests by method, route, status
- `http_request_duration_seconds` - Request latency (p50, p95, p99)
- `http_errors_total` - Failed requests by error type

### Response Metrics
- `http_response_size_bytes` - Response payload sizes
- `http_request_size_bytes` - Request payload sizes

---

## 2. Business Layer Metrics (Domain-Specific)

⚠️ **Requires manual instrumentation in services**

### User Operations
```typescript
// User registration
this.metricsService.incrementCounter('users_registered_total', {
  source: 'web',      // web, mobile, api
  plan: 'free',       // free, pro, enterprise
  status: 'success',
});

// User login attempts
this.metricsService.incrementCounter('user_login_attempts_total', {
  method: 'password', // password, oauth, sso
  status: 'success',  // success, failed
});

// Active users
this.metricsService.setGauge('users_active_count', activeUserCount);
```

### Integration Operations
```typescript
// Integration usage
this.metricsService.incrementCounter('integration_operations_total', {
  domain: 'gmail',
  operation: 'send_email',
  status: 'success',
});

// Integration sync duration
this.metricsService.recordHistogram('integration_sync_duration_seconds', duration, {
  domain: 'gmail',
  status: 'success',
});

// Integration sync items processed
this.metricsService.recordHistogram('integration_sync_items_count', itemCount, {
  domain: 'gmail',
  type: 'emails',
});
```

### Document/Content Operations
```typescript
// Documents processed
this.metricsService.incrementCounter('documents_processed_total', {
  type: 'pdf',        // pdf, docx, txt
  operation: 'index', // index, search, delete
  status: 'success',
});

// Document processing duration
this.metricsService.recordHistogram('document_processing_duration_seconds', duration, {
  type: 'pdf',
  size_category: 'large', // small, medium, large
});
```

### Search Operations
```typescript
// Search queries
this.metricsService.incrementCounter('search_queries_total', {
  type: 'full_text',   // full_text, semantic, hybrid
  status: 'success',
});

// Search result counts
this.metricsService.recordHistogram('search_results_count', resultCount, {
  type: 'full_text',
});

// Search latency
this.metricsService.recordHistogram('search_query_duration_seconds', duration, {
  type: 'full_text',
  result_size: 'small', // small, medium, large
});
```

---

## 3. Service Layer Metrics

⚠️ **Requires manual instrumentation in services**

### Service Method Performance
```typescript
// Service method duration (already in integration service)
this.metricsService.recordHistogram('service_method_duration_seconds', duration, {
  service: 'IntegrationService',
  method: 'readOne',
  status: 'success',
});

// Service method call count
this.metricsService.incrementCounter('service_method_calls_total', {
  service: 'IntegrationService',
  method: 'readOne',
});

// Service errors
this.metricsService.incrementCounter('service_errors_total', {
  service: 'IntegrationService',
  method: 'readOne',
  error_type: 'NotFoundError',
});
```

### Resource Operations
```typescript
// File operations
this.metricsService.incrementCounter('file_operations_total', {
  operation: 'read',  // read, write, delete
  type: 'icon',       // icon, manifest, document
  status: 'success',
});

// File sizes
this.metricsService.recordHistogram('file_size_bytes', sizeInBytes, {
  type: 'icon',
  operation: 'read',
});
```

---

## 4. Data Layer Metrics

⚠️ **Requires instrumentation in repositories/database layer**

### Database Connection Pool
```typescript
// Connection pool stats (check periodically)
this.metricsService.setGauge('database_connections_active', pool.activeCount, {
  database: 'postgresql',
});

this.metricsService.setGauge('database_connections_idle', pool.idleCount, {
  database: 'postgresql',
});

this.metricsService.setGauge('database_connections_waiting', pool.waitingCount, {
  database: 'postgresql',
});

this.metricsService.setGauge('database_connections_max', pool.maxConnections, {
  database: 'postgresql',
});
```

### Database Query Performance
```typescript
// Query duration
this.metricsService.recordHistogram('database_query_duration_seconds', duration, {
  operation: 'SELECT',  // SELECT, INSERT, UPDATE, DELETE
  table: 'integrations',
  status: 'success',
});

// Query count
this.metricsService.incrementCounter('database_queries_total', {
  operation: 'SELECT',
  table: 'integrations',
  status: 'success',
});

// Query result size
this.metricsService.recordHistogram('database_query_rows_returned', rowCount, {
  operation: 'SELECT',
  table: 'integrations',
});

// Slow queries (queries over threshold)
this.metricsService.incrementCounter('database_slow_queries_total', {
  operation: 'SELECT',
  table: 'integrations',
});
```

### Database Errors
```typescript
// Connection errors
this.metricsService.incrementCounter('database_connection_errors_total', {
  database: 'postgresql',
  error_type: 'timeout',
});

// Query errors
this.metricsService.incrementCounter('database_query_errors_total', {
  operation: 'SELECT',
  table: 'integrations',
  error_type: 'syntax_error',
});
```

### Cache Performance
```typescript
// Cache operations
this.metricsService.incrementCounter('cache_operations_total', {
  operation: 'get',
  result: 'hit',     // hit, miss
  cache: 'redis',
});

// Cache hit ratio (calculate from hits/total)
const hitRatio = cacheHits / (cacheHits + cacheMisses);
this.metricsService.setGauge('cache_hit_ratio', hitRatio, {
  cache: 'redis',
});

// Cache size
this.metricsService.setGauge('cache_size_bytes', cacheSize, {
  cache: 'redis',
});

// Cache evictions
this.metricsService.incrementCounter('cache_evictions_total', {
  cache: 'redis',
  reason: 'ttl_expired', // ttl_expired, memory_full, manual
});

// Cache operation duration
this.metricsService.recordHistogram('cache_operation_duration_seconds', duration, {
  operation: 'get',
  cache: 'redis',
});
```

---

## 5. Infrastructure Layer Metrics

✅ **Automatically collected by prom-client (Node.js default metrics)**

### Process Metrics (Auto-collected)
- `process_cpu_user_seconds_total` - User CPU time
- `process_cpu_system_seconds_total` - System CPU time
- `process_resident_memory_bytes` - Memory usage
- `process_heap_bytes` - Heap size
- `nodejs_eventloop_lag_seconds` - Event loop lag
- `nodejs_active_handles_total` - Active handles
- `nodejs_active_requests_total` - Active requests

### Custom Application Health
```typescript
// Application uptime
this.metricsService.setGauge('application_uptime_seconds',
  process.uptime()
);

// Application version
this.metricsService.setGauge('application_version_info', 1, {
  version: process.env.APP_VERSION || '1.0.0',
  environment: process.env.NODE_ENV || 'development',
});

// Health check status
this.metricsService.setGauge('application_health_status', healthStatus, {
  component: 'database', // database, cache, queue, external_api
});
```

---

## 6. Integration Layer Metrics

⚠️ **Requires instrumentation in external API clients and queue handlers**

### RabbitMQ Queue Metrics
```typescript
// Messages published
this.metricsService.incrementCounter('rabbitmq_messages_published_total', {
  queue: 'integration_events',
  event: 'integration.created',
});

// Messages consumed
this.metricsService.incrementCounter('rabbitmq_messages_consumed_total', {
  queue: 'integration_events',
  event: 'integration.created',
  status: 'success',
});

// Message processing duration
this.metricsService.recordHistogram('rabbitmq_message_processing_duration_seconds', duration, {
  queue: 'integration_events',
  event: 'integration.created',
});

// Queue depth (poll periodically)
this.metricsService.setGauge('rabbitmq_queue_depth', queueDepth, {
  queue: 'integration_events',
});

// Consumer lag
this.metricsService.setGauge('rabbitmq_consumer_lag_seconds', lagInSeconds, {
  queue: 'integration_events',
});

// Dead letter queue size
this.metricsService.setGauge('rabbitmq_dlq_depth', dlqDepth, {
  queue: 'integration_events_dlq',
});
```

### External API Calls
```typescript
// API call count
this.metricsService.incrementCounter('external_api_calls_total', {
  service: 'stripe',
  endpoint: 'create_payment',
  status: 'success',
});

// API call duration
this.metricsService.recordHistogram('external_api_call_duration_seconds', duration, {
  service: 'stripe',
  endpoint: 'create_payment',
  status: 'success',
});

// API errors
this.metricsService.incrementCounter('external_api_errors_total', {
  service: 'stripe',
  endpoint: 'create_payment',
  error_type: 'timeout',
  status_code: '500',
});

// API rate limit status
this.metricsService.setGauge('external_api_rate_limit_remaining', remaining, {
  service: 'stripe',
});

// Circuit breaker status
this.metricsService.setGauge('external_api_circuit_breaker_status', status, {
  service: 'stripe', // 0 = closed, 1 = open, 2 = half-open
});
```

### OAuth/Authentication
```typescript
// OAuth token refresh
this.metricsService.incrementCounter('oauth_token_refresh_total', {
  provider: 'google',
  status: 'success',
});

// OAuth errors
this.metricsService.incrementCounter('oauth_errors_total', {
  provider: 'google',
  error_type: 'invalid_grant',
});
```

---

## 7. Error Layer Metrics

⚠️ **Requires instrumentation in error handlers**

### Error Patterns
```typescript
// Validation errors
this.metricsService.incrementCounter('validation_errors_total', {
  service: 'IntegrationService',
  method: 'createOne',
  field: 'domain',
});

// Not found errors
this.metricsService.incrementCounter('resource_not_found_total', {
  resource_type: 'integration',
  operation: 'readOne',
});

// Permission errors
this.metricsService.incrementCounter('permission_errors_total', {
  resource_type: 'integration',
  operation: 'delete',
});

// Timeout errors
this.metricsService.incrementCounter('timeout_errors_total', {
  operation: 'database_query',
  timeout_threshold: '5s',
});
```

### Error Rate by Severity
```typescript
// Critical errors (require immediate action)
this.metricsService.incrementCounter('errors_by_severity_total', {
  severity: 'critical',
  component: 'database',
});

// Warning errors (investigate soon)
this.metricsService.incrementCounter('errors_by_severity_total', {
  severity: 'warning',
  component: 'external_api',
});
```

---

## 8. Security Metrics

⚠️ **Requires instrumentation in auth/security layer**

### Authentication
```typescript
// Login attempts
this.metricsService.incrementCounter('authentication_attempts_total', {
  method: 'password',
  status: 'success',
});

// Failed login attempts (potential brute force)
this.metricsService.incrementCounter('authentication_failures_total', {
  method: 'password',
  reason: 'invalid_password',
  user_exists: 'true',
});

// Session creation
this.metricsService.incrementCounter('sessions_created_total', {
  auth_method: 'password',
});

// Active sessions
this.metricsService.setGauge('sessions_active_count', sessionCount);
```

### Authorization
```typescript
// Authorization checks
this.metricsService.incrementCounter('authorization_checks_total', {
  resource: 'integration',
  action: 'delete',
  result: 'denied',
});

// Rate limiting
this.metricsService.incrementCounter('rate_limit_exceeded_total', {
  endpoint: '/v1/integration',
  user_id: userId,
});
```

---

## 9. Performance Indicators (SLIs)

### Golden Signals (USE/RED)

**RED Method (for request-driven services):**
- **Rate** - Requests per second
- **Errors** - Error rate
- **Duration** - Latency (p50, p95, p99)

**USE Method (for resource-driven components):**
- **Utilization** - % of resource used
- **Saturation** - Degree of queuing/waiting
- **Errors** - Error count

```typescript
// Request rate (requests per second)
// Calculated from: rate(http_requests_total[1m])

// Error rate (percentage)
// Calculated from: rate(http_errors_total[1m]) / rate(http_requests_total[1m])

// Apdex score (application performance index)
const apdex = (satisfiedCount + (toleratingCount * 0.5)) / totalRequests;
this.metricsService.setGauge('apdex_score', apdex, {
  threshold: '0.5s', // satisfied threshold
});
```

---

## 10. Custom Business KPIs

⚠️ **Highly specific to your application**

### Conversion Metrics
```typescript
// User journey completion
this.metricsService.incrementCounter('user_journey_completed_total', {
  journey: 'integration_setup',
  step: 'completed',
});

// Feature adoption
this.metricsService.setGauge('feature_active_users', activeUsers, {
  feature: 'semantic_search',
});
```

### Revenue/Business Metrics
```typescript
// Subscription changes
this.metricsService.incrementCounter('subscriptions_total', {
  action: 'upgrade',    // upgrade, downgrade, cancel
  from_plan: 'free',
  to_plan: 'pro',
});

// API usage (for billing)
this.metricsService.incrementCounter('api_usage_total', {
  user_id: userId,
  plan: 'pro',
  endpoint: '/v1/search',
});
```

---

## Monitoring Strategy

### High Priority Metrics (Alert on these)

1. **Error Rate** - `http_errors_total` > 5% of requests
2. **Latency** - p95 `http_request_duration_seconds` > 1 second
3. **Database Connection Pool** - `database_connections_active` > 90% of max
4. **Queue Depth** - `rabbitmq_queue_depth` growing unbounded
5. **External API Errors** - `external_api_errors_total` spike
6. **Memory Usage** - `process_resident_memory_bytes` approaching limit
7. **Event Loop Lag** - `nodejs_eventloop_lag_seconds` > 100ms

### Medium Priority Metrics (Monitor trends)

1. **Cache Hit Ratio** - `cache_hit_ratio` declining
2. **Slow Queries** - `database_slow_queries_total` increasing
3. **Service Method Duration** - `service_method_duration_seconds` trending up
4. **Business Metrics** - User signups, integrations created, searches performed

### Low Priority Metrics (Review periodically)

1. **Feature Usage** - Which features are most/least used
2. **User Behavior** - Journey completion rates
3. **Resource Utilization** - CPU/memory trends over time

---

## Implementation Checklist

### ✅ Already Implemented
- [x] HTTP request/response metrics (MetricsInterceptor)
- [x] Service method duration (in IntegrationService)
- [x] Error tracking by type (in services)
- [x] Default Node.js metrics (process, memory, etc.)

### ⚠️ To Implement

#### High Priority
- [ ] Database connection pool monitoring
- [ ] Database query performance tracking
- [ ] Cache hit/miss tracking
- [ ] RabbitMQ queue depth monitoring
- [ ] External API call tracking

#### Medium Priority
- [ ] Business metrics (users, integrations, etc.)
- [ ] Authentication/authorization metrics
- [ ] Rate limiting metrics
- [ ] Circuit breaker status

#### Low Priority
- [ ] Feature adoption metrics
- [ ] User journey tracking
- [ ] A/B test result tracking

---

## Metric Naming Best Practices

### Format
```
{namespace}_{subsystem}_{name}_{unit}_{suffix}
```

### Examples
- `http_requests_total` - HTTP requests (counter)
- `database_query_duration_seconds` - Query duration (histogram)
- `cache_hit_ratio` - Cache performance (gauge)
- `rabbitmq_queue_depth` - Queue size (gauge)

### Label Guidelines
- Use **consistent label names** across metrics
- Keep **cardinality low** (avoid unique IDs as labels)
- Use **bounded values** (status codes, not timestamps)
- Add **context** (service, method, operation)

### Good Labels
```typescript
{
  method: 'GET',
  route: '/v1/integration',
  status: '200',
  service: 'IntegrationService',
  operation: 'SELECT',
}
```

### Bad Labels (high cardinality)
```typescript
{
  request_id: 'req-12345',      // ❌ Unique per request
  timestamp: '2025-10-28...',   // ❌ Constantly changing
  user_id: 'user-abc',          // ❌ Too many unique values
  email: 'user@example.com',    // ❌ PII + high cardinality
}
```

---

## Related Documentation

- **HTTP Metrics**: Automated by `MetricsInterceptor` (see `controller.md`)
- **Service Metrics**: Manual instrumentation (see `metric.md` and `service.md`)
- **Tracing**: Distributed tracing patterns (see `trace.md`)
- **Logging**: Structured logging patterns (see `log.md`)
