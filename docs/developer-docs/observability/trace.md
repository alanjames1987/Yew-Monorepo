# Tracing Standards

Distributed tracing to Grafana Tempo using OpenTelemetry. With `TRACING_ENABLED=true`, `main.ts` starts the OpenTelemetry SDK with the HTTP and NestJS instrumentations, which trace incoming and outgoing HTTP calls and Nest request handling automatically.

**Current state:** `CustomTracingService` (below) is available, but no service outside `backend/src/common/` calls it yet, and the shipped homelab compose file sets `TRACING_ENABLED` to `false`. There is no database or queue instrumentation.

## Philosophy: Logging + HTTP Tracing Covers Most Needs

**We do not trace service methods by default.** HTTP-level tracing combined with structured logging provides excellent observability for most use cases.

### What You Get Automatically (No Code Required)

✅ **HTTP Request Tracing** - Every request traced with timing, status, route
✅ **Log Correlation** - All logs share `requestId` (and `jobId` for background jobs) for flow reconstruction. `traceId` is not currently populated in logs: `ContextInterceptor` captures the request before `TracingInterceptor` sets the trace ID
✅ **Error Tracking** - HTTP layer captures all unhandled exceptions

### When to Add Service-Level Tracing

Only add manual tracing for:
1. **Complex multi-step operations** (5+ sequential steps where you need timing breakdowns)
2. **Performance bottlenecks** (when HTTP trace shows slowness but you need granular timing)
3. **Distributed operations** (when one request triggers multiple background jobs or external calls)

**For simple CRUD operations, logging is sufficient.**

---

## Automatic Tracing

HTTP requests are traced automatically when `TRACING_ENABLED=true`. No manual code needed in controllers or services.

**Automatic spans created for:**
- Incoming HTTP requests (method, route, status, duration)
- NestJS request handling (the request context and controller handler)
- Outgoing HTTP calls made through Node's `http`/`https` modules

Database queries (TypeORM, OpenSearch) and Hatchet tasks are not traced.

---

## Manual Tracing (Use Sparingly)

**⚠️ Only use manual tracing when you specifically need performance breakdown of complex operations.**

For most services, skip `traceAsync` and rely on logs + HTTP tracing.

```typescript
import { Injectable } from '@nestjs/common';
import { CustomTracingService } from '../../common/tracing/tracing.service';

@Injectable()
export class UserService {
  constructor(private readonly tracingService: CustomTracingService) {}

  async createUser(values: UserCreateInput): Promise<User> {
    return await this.tracingService.traceAsync(
      'UserService.createUser',
      async (span) => {
        // Add span attributes
        span.setAttributes({
          'user.email': values.email,
          'user.role': values.role,
        });

        // Business logic
        const user = await this.repository.save(values);

        // Add result attributes
        span.setAttributes({
          'user.id': user.id,
          'user.created': true,
        });

        return this.toUser(user);
      },
      {
        'service.name': 'UserService',
        'operation.type': 'create',
      },
    );
  }
}
```

## Trace Context

Trace context flows through HTTP requests via W3C Trace Context headers. Hatchet tasks do not carry trace context.

`ContextService.getLoggingContext()` returns `traceId` and `spanId` fields, but they are currently always undefined for HTTP requests (see Log Correlation above). To read the active span's ids, use OpenTelemetry directly:

```typescript
const span = this.tracingService.getActiveSpan();
const traceId = span?.spanContext().traceId;
```

## Span Attributes

Add metadata to spans for filtering and analysis.

```typescript
span.setAttributes({
  'service.name': 'UserService',
  'service.method': 'readOne',
  'resource.id': userId,
  'resource.type': 'user',
  'operation.type': 'read',
});
```

**Common attributes:**
- `service.name` - Service class name
- `service.method` - Method name
- `resource.id` - Entity ID
- `resource.type` - Entity type (user, order, etc.)
- `operation.type` - Operation (create, read, update, delete)
- `error.type` - Error class name (on errors)
- `http.method` - HTTP method
- `http.route` - API route

## Span Events

Add timeline events to spans.

```typescript
span.addEvent('validation.started');
await validateInput(values);
span.addEvent('validation.completed');

span.addEvent('cache.miss', { key: cacheKey });
```

## Error Handling

Errors are automatically recorded in spans when using `traceAsync`.

```typescript
return await this.tracingService.traceAsync(
  'UserService.readOne',
  async (span) => {
    const user = await this.repository.findOne({ where: { id } });

    if (!user) {
      // Error automatically recorded by traceAsync
      throw new UserNotFoundError(id);
    }

    return this.toUser(user);
  },
);
```

Manual error recording:

```typescript
try {
  await operation();
} catch (error) {
  span.recordException(error as Error);
  span.setStatus({
    code: SpanStatusCode.ERROR,
    message: error.message,
  });
  throw error;
}
```

## Anti-Patterns

**Don't trace every method**
Only trace important business operations. HTTP is automatic.

```typescript
// Bad - unnecessary tracing
async toUser(entity: UserEntity): Promise<User> {
  return await this.tracingService.traceAsync('toUser', async () => {
    return { id: entity.id, name: entity.name };  // Too granular
  });
}

// Good - trace business operations
async processOrder(values: OrderInput): Promise<Order> {
  return await this.tracingService.traceAsync('OrderService.processOrder', async (span) => {
    // Complex multi-step operation worth tracing
  });
}
```

**Don't forget to pass span to callback**
The span parameter is needed to add attributes and events.

```typescript
// Bad - no span parameter
this.tracingService.traceAsync('operation', async () => {
  // Can't add attributes or events
  return result;
});

// Good - use span parameter
this.tracingService.traceAsync('operation', async (span) => {
  span.setAttributes({ key: 'value' });
  return result;
});
```

**Don't add high cardinality attributes**
Avoid unbounded values like user IDs in span names or high-cardinality attributes.

```typescript
// Bad - unique span names
this.tracingService.traceAsync(`UserService.getUser.${userId}`, ...);  // WRONG

// Good - attributes for variable data
this.tracingService.traceAsync('UserService.getUser', async (span) => {
  span.setAttributes({ 'user.id': userId });  // Right
});
```

**Don't block on tracing**
Tracing is async and non-blocking. Don't await span operations.

**Other mistakes:**
- Forgetting to set span status on errors
- Not adding useful attributes to spans
- Creating spans for trivial operations
- Not using traceAsync for error handling
