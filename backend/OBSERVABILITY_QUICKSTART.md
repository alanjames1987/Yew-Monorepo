# Observability Quick Start Guide

This guide helps you quickly add full observability (logging, tracing, metrics) to any new service or module.

## TL;DR - What You Get

✅ **Automatic HTTP Metrics** - Request rate, duration, errors (no code needed)
✅ **Automatic Tracing Context** - Distributed tracing across services (no manual extraction)
✅ **Automatic Response Enrichment** - RequestId, duration, timestamp added to responses
✅ **Manual Service Metrics** - Business metrics, database, cache, external APIs
✅ **Health Checks** - Component health monitoring with metrics
✅ **Dual Output** - Everything goes to both LGTM stack and Datadog

## 1. Controllers (Automatic - No Code Needed!)

Controllers get automatic observability via global interceptors. With **ContextService**, you don't even need to pass context parameters:

```typescript
import { Controller, Get, Query } from '@nestjs/common';

@Controller({ version: '1', path: 'example' })
export class ExampleController {
  constructor(private readonly exampleService: ExampleService) {}

  @Get()
  async readMany(@Query() query: ExampleReadManyQueryDTO) {
    // Context (requestId, userId, traceId, spanId) automatically available via ContextService!
    // No need to extract from request and pass to service
    const result = await this.exampleService.readMany({
      filter: query.filter,  // Only business parameters!
      skip: query.skip,
      limit: query.limit,
    });

    return new ResponseDTO({ result });
    // Metrics automatically recorded ✅
    // Response automatically enriched ✅
  }
}
```

**What happens automatically:**
- ✅ ContextInterceptor stores requestId, userId, traceId, spanId in AsyncLocalStorage
- ✅ HTTP metrics recorded (rate, duration, status)
- ✅ Trace context extracted and attached to request
- ✅ Response gets requestId, duration, timestamp

**What you DON'T need:**
- ❌ No `@Req() req: BaseRequest` parameter
- ❌ No manual `metricsService` injection
- ❌ No manual trace context extraction
- ❌ No manual context parameter passing to services
- ❌ No manual timing/duration tracking
- ❌ No try-catch for metrics

## 2. Services (Manual Instrumentation with ContextService)

Services need manual instrumentation for business operations. Use **ContextService** to access request context automatically without passing parameters:

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { CustomTracingService } from '../../common/tracing/tracing.service';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { ContextService } from '../../common/context/context.service';

@Injectable()
export class ExampleService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracingService: CustomTracingService,
    private readonly metricsService: CustomMetricsService,
    private readonly contextService: ContextService, // ← NEW!
  ) {}

  async readMany(values: ExampleReadManyInput): Promise<ExampleReadManyOutput> {
    // Wrap in span for tracing
    return await this.tracingService.traceAsync(
      'ExampleService.readMany',
      async (span) => {
        const startTime = Date.now();

        // Get context from ContextService - no parameter passing needed!
        const context = {
          module: 'ExampleService',
          method: 'readMany',
          ...this.contextService.getLoggingContext(), // ← Automatic context!
        };

        // Add span attributes
        span.setAttributes({
          'service.name': 'ExampleService',
          'service.method': 'readMany',
          'user.id': this.contextService.getUserIdOr('anonymous'), // ← From ContextService!
        });

        this.logger.logWithContext('Starting readMany', context);

        try {
          // Your business logic here with clean parameters (no context fields!)
          const results = await this.doWork();

          // Success metrics
          const duration = (Date.now() - startTime) / 1000;
          this.metricsService.recordHistogram('service_method_duration_seconds', duration, {
            service: 'ExampleService',
            method: 'readMany',
            status: 'success',
          });

          this.logger.logWithContext('Completed readMany', context);

          return results;
        } catch (error) {
          // Error metrics
          this.metricsService.incrementCounter('service_errors_total', {
            service: 'ExampleService',
            method: 'readMany',
            error_type: error.constructor.name,
          });

          span.recordException(error as Error);

          this.logger.errorWithContext(
            'Error in readMany',
            error instanceof Error ? error.stack || '' : String(error),
            context,
          );

          throw error;
        }
      },
    );
  }
}
```

**Required instrumentation:**
- ✅ Inject `ContextService` in constructor
- ✅ Wrap method in `tracingService.traceAsync()`
- ✅ Get logging context with `contextService.getLoggingContext()`
- ✅ Add span attributes
- ✅ Log start/completion
- ✅ Record duration metrics
- ✅ Record error metrics

**Benefits of ContextService:**
- ✅ No need to pass `requestId`, `userId`, `traceId`, `spanId` as parameters
- ✅ Cleaner Input interfaces (only business parameters)
- ✅ Context automatically available anywhere in the request chain
- ✅ Less boilerplate code

## 3. Database Operations

Use helper function to track all database queries:

```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { trackDatabaseQuery } from '../../common/metrics/database.interceptor';

@Injectable()
export class ExampleRepository {
  constructor(
    @InjectRepository(ExampleEntity)
    private readonly repository: Repository<ExampleEntity>,
    private readonly metricsService: CustomMetricsService,
  ) {}

  async findOne(id: string): Promise<ExampleEntity | null> {
    return await trackDatabaseQuery(
      this.metricsService,
      'SELECT',
      'examples',
      async () => {
        return await this.repository.findOne({ where: { id } });
      },
    );
  }
}
```

**Metrics produced:**
- `database_queries_total` - Query count by operation/table
- `database_query_duration_seconds` - Query duration
- `database_slow_queries_total` - Slow queries (>1s)

## 4. Cache Operations

Use helper function to track cache operations:

```typescript
import { Injectable } from '@nestjs/common';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { trackCacheOperation } from '../../common/metrics/database.interceptor';

@Injectable()
export class CacheService {
  constructor(private readonly metricsService: CustomMetricsService) {}

  async get<T>(key: string): Promise<T | null> {
    return await trackCacheOperation(
      this.metricsService,
      'get',
      'redis',
      async () => {
        // Your cache get logic
        return null;
      },
    );
  }
}
```

**Metrics produced:**
- `cache_operations_total` - Operations by type/result (hit/miss)
- `cache_operation_duration_seconds` - Operation duration

## 5. External API Calls

Use helper function to track external API calls:

```typescript
import { Injectable } from '@nestjs/common';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { trackExternalAPICall } from '../../common/metrics/database.interceptor';

@Injectable()
export class StripeService {
  constructor(private readonly metricsService: CustomMetricsService) {}

  async createPayment(amount: number): Promise<any> {
    return await trackExternalAPICall(
      this.metricsService,
      'stripe',
      'create_payment',
      async () => {
        // Your Stripe API call
        return {};
      },
    );
  }
}
```

**Metrics produced:**
- `external_api_calls_total` - API call count by service/endpoint
- `external_api_call_duration_seconds` - Call duration
- `external_api_errors_total` - API errors

## 6. Business Metrics

Add business metrics for domain-specific operations:

```typescript
// User registered
this.metricsService.incrementCounter('users_registered_total', {
  source: 'web',
  plan: 'free',
  status: 'success',
});

// Active user count
this.metricsService.setGauge('users_active_count', activeUserCount);

// Order value
this.metricsService.recordHistogram('order_value_dollars', orderTotal, {
  currency: 'USD',
  category: 'electronics',
});
```

## 7. RabbitMQ Event Handlers

Add metrics to message handlers:

```typescript
@EventPattern('example.created')
async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  const channel = context.getChannelRef();
  const originalMsg = context.getMessage();
  const startTime = Date.now();

  try {
    await this.exampleService.processCreatedEvent(data);

    const duration = (Date.now() - startTime) / 1000;

    this.metricsService.incrementCounter('rabbitmq_messages_processed_total', {
      queue: 'example_events',
      event: 'example.created',
      status: 'success',
    });

    this.metricsService.recordHistogram('rabbitmq_message_processing_duration_seconds', duration, {
      queue: 'example_events',
      event: 'example.created',
    });

    channel.ack(originalMsg);
  } catch (error) {
    this.metricsService.incrementCounter('rabbitmq_message_errors_total', {
      queue: 'example_events',
      event: 'example.created',
      error_type: error.constructor.name,
    });

    channel.nack(originalMsg, false, false);
  }
}
```

## Checklist for New Services

### Controller
- [ ] No changes needed! Automatic observability ✅
- [ ] No context parameter passing needed! ContextService handles it ✅

### Service
- [ ] Inject `CustomLoggerService`
- [ ] Inject `CustomTracingService`
- [ ] Inject `CustomMetricsService`
- [ ] Inject `ContextService` ← NEW!
- [ ] Remove `requestId`, `userId`, `traceId`, `spanId` from Input interfaces
- [ ] Wrap methods in `traceAsync()`
- [ ] Use `contextService.getLoggingContext()` for logging context
- [ ] Add span attributes
- [ ] Record duration metrics
- [ ] Record error metrics
- [ ] Add business metrics (if applicable)

### Repository
- [ ] Inject `CustomMetricsService`
- [ ] Wrap queries in `trackDatabaseQuery()`

### External Services
- [ ] Inject `CustomMetricsService`
- [ ] Wrap API calls in `trackExternalAPICall()`

### Cache
- [ ] Inject `CustomMetricsService`
- [ ] Wrap operations in `trackCacheOperation()`

### Event Handlers
- [ ] Inject `CustomMetricsService`
- [ ] Record message processing metrics
- [ ] Record duration
- [ ] Record errors

## Viewing Your Metrics

### Prometheus/Grafana
Access Grafana at `http://localhost:3000`

**Useful queries:**
```promql
# Request rate
rate(http_requests_total[5m])

# Error rate
rate(http_errors_total[5m]) / rate(http_requests_total[5m])

# 95th percentile latency
histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))

# Database query duration
histogram_quantile(0.95, rate(database_query_duration_seconds_bucket[5m]))

# Active users
users_active_count
```

### Datadog
Access at `https://app.datadoghq.com`

Filter by:
- Service: `yew-backend`
- Environment: `development`, `staging`, `production`

## Common Patterns

### Pattern 1: Service Method with Full Observability

```typescript
async methodName(values: MethodInput): Promise<MethodOutput> {
  return await this.tracingService.traceAsync(
    'ServiceName.methodName',
    async (span) => {
      const startTime = Date.now();
      const context = {
        module: 'ServiceName',
        method: 'methodName',
        requestId: values.requestId,
        userId: values.userId,
        traceId: values.traceId,
        spanId: values.spanId,
      };

      span.setAttributes({
        'service.name': 'ServiceName',
        'service.method': 'methodName',
      });

      this.logger.logWithContext('Starting methodName', context);

      try {
        const result = await this.doWork();

        const duration = (Date.now() - startTime) / 1000;
        this.metricsService.recordHistogram('service_method_duration_seconds', duration, {
          service: 'ServiceName',
          method: 'methodName',
          status: 'success',
        });

        this.logger.logWithContext('Completed methodName', context);

        return result;
      } catch (error) {
        this.metricsService.incrementCounter('service_errors_total', {
          service: 'ServiceName',
          method: 'methodName',
          error_type: error.constructor.name,
        });

        span.recordException(error as Error);

        this.logger.errorWithContext('Error in methodName', error.stack || '', context);

        throw error;
      }
    },
  );
}
```

### Pattern 2: Database Query with Metrics

```typescript
async findOne(id: string) {
  return await trackDatabaseQuery(
    this.metricsService,
    'SELECT',
    'table_name',
    async () => {
      return await this.repository.findOne({ where: { id } });
    },
  );
}
```

### Pattern 3: Business Event

```typescript
// After successful operation
this.metricsService.incrementCounter('business_event_name_total', {
  category: 'value',
  status: 'success',
});
```

## Anti-Patterns to Avoid

❌ **Don't add metrics to controllers** - Use interceptors
❌ **Don't manually extract trace context** - Use TracingInterceptor
❌ **Don't forget to log errors** - Always log before throwing
❌ **Don't use high-cardinality labels** - No request IDs, timestamps
❌ **Don't skip error metrics** - Track both success and failure

## Troubleshooting

### Metrics not appearing in Prometheus
1. Check `/metrics` endpoint: `curl http://localhost:3000/metrics`
2. Verify Prometheus is scraping your service
3. Check metric names for typos

### Traces not appearing in Tempo
1. Verify `OTEL_ENABLED=true`
2. Check OpenTelemetry is initialized in `main.ts`
3. Verify Tempo endpoint is correct

### Metrics not appearing in Datadog
1. Verify `DD_METRICS_ENABLED=true`
2. Check Datadog agent is running
3. Verify `DD_AGENT_HOST` and `DD_DOGSTATSD_PORT`

## Related Documentation

- **Controller patterns**: `backend/src/v1/_example/controller.md`
- **Service patterns**: `backend/src/v1/_example/service.md`
- **Tracing guide**: `backend/src/v1/_example/trace.md`
- **Metrics guide**: `backend/src/v1/_example/metric.md`
- **Logging guide**: `backend/src/v1/_example/log.md`
- **Observability checklist**: `backend/src/v1/_example/observability-checklist.md`
- **Implementation examples**: `backend/src/v1/_example/metrics-implementation-examples.md`
