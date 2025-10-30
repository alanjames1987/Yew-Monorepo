# NestJS Distributed Tracing Standards

This document outlines the patterns and conventions for implementing distributed tracing using OpenTelemetry, Tempo, and Datadog in this NestJS application.

## Overview

Distributed tracing helps track requests across multiple services, databases, and external APIs. This application sends traces to:
1. **Grafana Tempo** - Self-hosted distributed tracing backend (LGTM stack)
2. **Datadog APM** - Cloud-based application performance monitoring

Tracing provides observability into:
- Request flow across services
- Performance bottlenecks
- Dependency relationships
- Error propagation

## Architecture

### Trace Components

- **Trace**: A complete journey of a request through the system
- **Span**: A single operation within a trace (e.g., HTTP request, database query, service method)
- **Trace ID**: Unique identifier for the entire trace
- **Span ID**: Unique identifier for a specific span
- **Parent Span**: The span that initiated the current span

### Span Hierarchy

```
Trace: 1234567890abcdef
├── Span: HTTP POST /v1/integration (root span)
│   ├── Span: IntegrationController.createOne
│   │   ├── Span: IntegrationService.createOne
│   │   │   ├── Span: Database INSERT
│   │   │   └── Span: RabbitMQ emit
│   │   └── Span: Response serialization
└── Span: HTTP Response
```

## Setup

### Dependencies

Required packages:
```json
{
  "@opentelemetry/sdk-node": "^0.45.0",
  "@opentelemetry/auto-instrumentations-node": "^0.39.0",
  "@opentelemetry/exporter-trace-otlp-http": "^0.45.0",
  "@opentelemetry/sdk-trace-node": "^1.18.0",
  "@opentelemetry/resources": "^1.18.0",
  "@opentelemetry/semantic-conventions": "^1.18.0",
  "@opentelemetry/instrumentation-http": "^0.45.0",
  "@opentelemetry/instrumentation-express": "^0.34.0",
  "@opentelemetry/instrumentation-nestjs-core": "^0.34.0",
  "dd-trace": "^4.0.0"
}
```

### Environment Variables

```env
# OpenTelemetry Configuration
OTEL_ENABLED=true
OTEL_SERVICE_NAME=yew-backend
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318

# Tempo Configuration
TEMPO_ENDPOINT=http://localhost:4318/v1/traces

# Datadog APM Configuration
DD_TRACE_ENABLED=true
DD_SERVICE=yew-backend
DD_ENV=development
DD_VERSION=1.0.0
DD_AGENT_HOST=localhost
DD_TRACE_AGENT_PORT=8126

# Service Information
SERVICE_NAME=yew-backend
NODE_ENV=development
```

## Tracing Service

### Service Location

Create tracing service at `backend/src/common/tracing/tracing.service.ts`:

```typescript
import { Injectable, OnModuleInit } from '@nestjs/common';
import { trace, context, Span, SpanStatusCode } from '@opentelemetry/api';

@Injectable()
export class CustomTracingService implements OnModuleInit {
  private readonly tracer;

  constructor() {
    this.tracer = trace.getTracer('yew-backend');
  }

  onModuleInit() {
    console.log('CustomTracingService initialized');
  }

  /**
   * Start a new span
   * @param name - Span name (e.g., 'IntegrationService.createOne')
   * @param attributes - Span attributes/tags
   * @returns Active span
   */
  startSpan(name: string, attributes?: Record<string, any>): Span {
    const span = this.tracer.startSpan(name, {
      attributes: attributes || {},
    });

    return span;
  }

  /**
   * Execute a function within a span context
   * @param name - Span name
   * @param fn - Function to execute
   * @param attributes - Span attributes
   * @returns Result of the function
   */
  async traceAsync<T>(
    name: string,
    fn: (span: Span) => Promise<T>,
    attributes?: Record<string, any>,
  ): Promise<T> {
    const span = this.startSpan(name, attributes);

    try {
      const result = await context.with(
        trace.setSpan(context.active(), span),
        async () => {
          return await fn(span);
        },
      );

      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      return result;
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : String(error),
      });
      span.end();
      throw error;
    }
  }

  /**
   * Get the current active span
   */
  getActiveSpan(): Span | undefined {
    return trace.getActiveSpan();
  }

  /**
   * Add attributes to the current active span
   */
  setAttributes(attributes: Record<string, any>): void {
    const span = this.getActiveSpan();
    if (span) {
      span.setAttributes(attributes);
    }
  }

  /**
   * Add an event to the current active span
   */
  addEvent(name: string, attributes?: Record<string, any>): void {
    const span = this.getActiveSpan();
    if (span) {
      span.addEvent(name, attributes);
    }
  }

  /**
   * Record an exception on the current active span
   */
  recordException(error: Error): void {
    const span = this.getActiveSpan();
    if (span) {
      span.recordException(error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error.message,
      });
    }
  }
}
```

### Module Setup

Create `backend/src/common/tracing/tracing.module.ts`:

```typescript
import { Module, Global } from '@nestjs/common';
import { CustomTracingService } from './tracing.service';

@Global()
@Module({
  providers: [CustomTracingService],
  exports: [CustomTracingService],
})
export class TracingModule {}
```

Import in your main AppModule:

```typescript
import { TracingModule } from './common/tracing/tracing.module';

@Module({
  imports: [
    TracingModule,
    // ... other modules
  ],
})
export class AppModule {}
```

## Service Input Interfaces

All service input interfaces must include `traceId` and `spanId` for tracing:

```typescript
export interface ModuleNameReadManyInput {
  user?: any;
  requestId?: string;
  userId?: string;
  traceId?: string;        // Trace ID from OpenTelemetry
  spanId?: string;         // Parent span ID
  filter?: ModuleNameFilter;
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: string;
}

export interface ModuleNameReadOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  traceId?: string;
  spanId?: string;
  id: string;
}
```

## Controller Patterns

### Extract Trace Context

Extract trace context from request and pass to service:

```typescript
import { Controller, Get, Req } from '@nestjs/common';
import { trace } from '@opentelemetry/api';

@Controller({ version: '1', path: 'module-name' })
export class ModuleNameController {
  constructor(
    private readonly moduleNameService: ModuleNameService,
    private readonly tracingService: CustomTracingService,
  ) {}

  @Get()
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: ModuleNameReadManyQueryDTO,
  ): Promise<ModuleNameReadManyResponseDTO> {
    // Get active span context
    const activeSpan = trace.getActiveSpan();
    const spanContext = activeSpan?.spanContext();

    const { total, results } = await this.moduleNameService.readMany({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
      traceId: spanContext?.traceId,
      spanId: spanContext?.spanId,
      filter: query.filter,
      skip: query.skip,
      limit: query.limit,
      sortKey: query.sortKey,
      sortValue: query.sortValue,
    });

    return new ModuleNameReadManyResponseDTO({
      query,
      total,
      results,
    });
  }
}
```

### Manual Span Creation

For operations requiring custom spans:

```typescript
@Post()
async createOne(
  @Req() req: BaseRequest,
  @Body() body: ModuleNameCreateOneBodyDTO,
): Promise<ModuleNameCreateOneResponseDTO> {
  return await this.tracingService.traceAsync(
    'ModuleNameController.createOne',
    async (span) => {
      // Add custom attributes
      span.setAttributes({
        'http.method': 'POST',
        'http.route': '/v1/module-name',
        'user.id': req.user?._id,
        'module.name': body.name,
      });

      const activeSpan = trace.getActiveSpan();
      const spanContext = activeSpan?.spanContext();

      const result = await this.moduleNameService.createOne({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        traceId: spanContext?.traceId,
        spanId: spanContext?.spanId,
        name: body.name,
      });

      // Add event to span
      span.addEvent('module.created', {
        'module.id': result.id,
        'module.name': result.name,
      });

      return new ModuleNameCreateOneResponseDTO({ result });
    },
  );
}
```

## Service Patterns

### Service with Tracing

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { CustomTracingService } from '../../common/tracing/tracing.service';

@Injectable()
export class ModuleNameService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracingService: CustomTracingService,
  ) {}

  async readMany(
    values: ModuleNameReadManyInput,
  ): Promise<ModuleNameReadManyOutput> {
    return await this.tracingService.traceAsync(
      'ModuleNameService.readMany',
      async (span) => {
        const context = {
          module: 'ModuleNameService',
          method: 'readMany',
          requestId: values.requestId,
          userId: values.userId,
          traceId: values.traceId,
          spanId: values.spanId,
        };

        // Add span attributes
        span.setAttributes({
          'service.name': 'ModuleNameService',
          'service.method': 'readMany',
          'user.id': values.userId || 'anonymous',
          'request.id': values.requestId || '',
        });

        this.logger.logWithContext('Starting readMany', context);

        try {
          // Database query span
          const entities = await this.tracingService.traceAsync(
            'ModuleNameService.readMany.databaseQuery',
            async (dbSpan) => {
              dbSpan.setAttributes({
                'db.system': 'postgresql',
                'db.operation': 'SELECT',
              });

              return await this.repository.find({
                where: values.filter,
                skip: values.skip,
                take: values.limit,
              });
            },
          );

          const results = entities.map(entity => this.toModuleName(entity));

          // Add result summary to span
          span.setAttributes({
            'result.count': results.length,
            'result.total': results.length,
          });

          this.logger.logWithContext('Completed readMany', {
            ...context,
            total: results.length,
          });

          return {
            total: results.length,
            results,
          };
        } catch (error) {
          // Record exception in span
          span.recordException(error as Error);

          this.logger.errorWithContext(
            'Error in readMany',
            error instanceof Error ? error.stack || '' : String(error),
            {
              ...context,
              error: error instanceof Error ? error.message : String(error),
            },
          );
          throw error;
        }
      },
    );
  }

  async readOne(
    values: ModuleNameReadOneInput,
  ): Promise<ModuleName> {
    return await this.tracingService.traceAsync(
      'ModuleNameService.readOne',
      async (span) => {
        const context = {
          module: 'ModuleNameService',
          method: 'readOne',
          requestId: values.requestId,
          userId: values.userId,
          traceId: values.traceId,
          spanId: values.spanId,
          id: values.id,
        };

        span.setAttributes({
          'service.name': 'ModuleNameService',
          'service.method': 'readOne',
          'resource.id': values.id,
          'user.id': values.userId || 'anonymous',
        });

        this.logger.logWithContext('Starting readOne', context);

        try {
          const entity = await this.tracingService.traceAsync(
            'ModuleNameService.readOne.databaseQuery',
            async (dbSpan) => {
              dbSpan.setAttributes({
                'db.system': 'postgresql',
                'db.operation': 'SELECT',
                'db.query.id': values.id,
              });

              return await this.repository.findOne({
                where: { id: values.id },
              });
            },
          );

          if (!entity) {
            span.addEvent('resource.not_found', {
              'resource.id': values.id,
            });

            this.logger.errorWithContext(
              `Resource not found: ${values.id}`,
              '',
              context,
            );
            throw new ModuleNameNotFoundError(values.id);
          }

          span.setAttributes({
            'resource.found': true,
            'resource.name': entity.name,
          });

          this.logger.logWithContext('Completed readOne', {
            ...context,
            name: entity.name,
          });

          return this.toModuleName(entity);
        } catch (error) {
          if (!(error instanceof ModuleNameNotFoundError)) {
            span.recordException(error as Error);

            this.logger.errorWithContext(
              'Error in readOne',
              error instanceof Error ? error.stack || '' : String(error),
              {
                ...context,
                error: error instanceof Error ? error.message : String(error),
              },
            );
          }
          throw error;
        }
      },
    );
  }
}
```

## Span Attributes

### Standard Attributes

Use semantic conventions for common attributes:

```typescript
// HTTP attributes
span.setAttributes({
  'http.method': 'POST',
  'http.route': '/v1/integration',
  'http.status_code': 200,
  'http.url': req.url,
});

// Database attributes
span.setAttributes({
  'db.system': 'postgresql',
  'db.operation': 'SELECT',
  'db.table': 'users',
  'db.query.id': userId,
});

// Service attributes
span.setAttributes({
  'service.name': 'IntegrationService',
  'service.method': 'createOne',
  'service.version': '1.0.0',
});

// User attributes
span.setAttributes({
  'user.id': userId,
  'user.email': userEmail,
  'user.role': userRole,
});

// Business attributes
span.setAttributes({
  'integration.domain': domain,
  'integration.type': type,
  'order.id': orderId,
  'payment.amount': amount,
});
```

### Custom Attributes

Add domain-specific attributes:

```typescript
span.setAttributes({
  'moduleName.field1': value1,
  'moduleName.field2': value2,
  'moduleName.action': 'create',
  'moduleName.result': 'success',
});
```

## Span Events

### Adding Events

Add events to mark important moments in a span:

```typescript
// Mark validation start
span.addEvent('validation.start', {
  'validation.fields': ['email', 'name'],
});

// Mark validation complete
span.addEvent('validation.complete', {
  'validation.result': 'success',
});

// Mark database operation start
span.addEvent('database.query.start', {
  'db.operation': 'INSERT',
  'db.table': 'users',
});

// Mark database operation complete
span.addEvent('database.query.complete', {
  'db.rows_affected': 1,
});

// Mark external API call
span.addEvent('external.api.call', {
  'api.endpoint': 'https://api.example.com/data',
  'api.method': 'GET',
});
```

## Error Handling

### Recording Exceptions

```typescript
try {
  const result = await this.performOperation();
  span.setStatus({ code: SpanStatusCode.OK });
  return result;
} catch (error) {
  // Record exception with full details
  span.recordException(error as Error);

  // Set span status to error
  span.setStatus({
    code: SpanStatusCode.ERROR,
    message: error instanceof Error ? error.message : String(error),
  });

  // Add error attributes
  span.setAttributes({
    'error.type': error.constructor.name,
    'error.message': error instanceof Error ? error.message : String(error),
    'error.stack': error instanceof Error ? error.stack || '' : '',
  });

  throw error;
}
```

## External Service Calls

### HTTP Calls with Trace Context

Propagate trace context to external services:

```typescript
async callExternalAPI(
  values: CallExternalAPIInput,
): Promise<ExternalAPIResult> {
  return await this.tracingService.traceAsync(
    'ModuleNameService.callExternalAPI',
    async (span) => {
      span.setAttributes({
        'http.method': 'POST',
        'http.url': 'https://api.example.com/endpoint',
        'external.service': 'example-api',
      });

      // Get current trace context
      const activeSpan = trace.getActiveSpan();
      const spanContext = activeSpan?.spanContext();

      // Inject trace context into headers
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (spanContext) {
        // W3C Trace Context format
        headers['traceparent'] = `00-${spanContext.traceId}-${spanContext.spanId}-01`;
      }

      const response = await fetch('https://api.example.com/endpoint', {
        method: 'POST',
        headers,
        body: JSON.stringify(values.data),
      });

      span.setAttributes({
        'http.status_code': response.status,
        'http.response.size': response.headers.get('content-length') || 0,
      });

      if (!response.ok) {
        span.addEvent('http.request.failed', {
          'http.status_code': response.status,
        });
        throw new Error(`API call failed with status ${response.status}`);
      }

      return await response.json();
    },
  );
}
```

## RabbitMQ Events with Tracing

### Emitting Events with Trace Context

```typescript
@Post()
async createOne(
  @Req() req: BaseRequest,
  @Body() body: ModuleNameCreateOneBodyDTO,
): Promise<ModuleNameCreateOneResponseDTO> {
  const result = await this.moduleNameService.createOne({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
    name: body.name,
  });

  // Get current trace context
  const activeSpan = trace.getActiveSpan();
  const spanContext = activeSpan?.spanContext();

  // Emit event with trace context
  this.rabbitMQClient.emit('moduleName.created', {
    id: result.id,
    name: result.name,
    timestamp: new Date(),
    // Include trace context
    traceId: spanContext?.traceId,
    spanId: spanContext?.spanId,
    requestId: req.requestId,
  });

  return new ModuleNameCreateOneResponseDTO({ result });
}
```

### Receiving Events with Trace Context

```typescript
import { trace, context, propagation } from '@opentelemetry/api';

@EventPattern('moduleName.created')
async handleCreated(@Payload() data: any, @Ctx() rmqContext: RmqContext) {
  const channel = rmqContext.getChannelRef();
  const originalMsg = rmqContext.getMessage();

  // Extract trace context from message
  const traceParent = data.traceId && data.spanId
    ? `00-${data.traceId}-${data.spanId}-01`
    : undefined;

  // Create new span as child of received trace context
  await this.tracingService.traceAsync(
    'ModuleNameHandler.handleCreated',
    async (span) => {
      span.setAttributes({
        'messaging.system': 'rabbitmq',
        'messaging.operation': 'process',
        'messaging.destination': 'moduleName.created',
        'event.id': data.id,
        'trace.parent': traceParent || 'none',
      });

      try {
        console.log('Received moduleName.created event:', data);

        await this.moduleNameService.processCreatedEvent({
          id: data.id,
          name: data.name,
          timestamp: data.timestamp,
          requestId: data.requestId,
          traceId: data.traceId,
          spanId: span.spanContext().spanId,
        });

        channel.ack(originalMsg);

        span.setStatus({ code: SpanStatusCode.OK });
      } catch (error) {
        console.error('Error processing moduleName.created event:', error);

        span.recordException(error as Error);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error ? error.message : String(error),
        });

        channel.nack(originalMsg, false, false);
      }
    },
  );
}
```

## Trace Sampling

### Sampling Configuration

Configure in `main.ts` or tracing setup:

```typescript
import { TraceIdRatioBasedSampler, ParentBasedSampler } from '@opentelemetry/sdk-trace-node';

// Sample 100% in development, 10% in production
const sampler = new ParentBasedSampler({
  root: new TraceIdRatioBasedSampler(
    process.env.NODE_ENV === 'production' ? 0.1 : 1.0
  ),
});
```

## Viewing Traces

### Grafana Tempo

1. Access Grafana at `http://localhost:3000`
2. Navigate to Explore → Tempo
3. Search by:
   - Trace ID
   - Service name
   - Operation name
   - Tags/attributes

**TraceQL Queries**:
```
{ service.name = "yew-backend" }
{ service.name = "yew-backend" && http.status_code = 500 }
{ service.name = "yew-backend" && user.id = "user-123" }
{ duration > 1s }
```

### Datadog APM

1. Go to https://app.datadoghq.com/apm/traces
2. Filter by:
   - Service: `yew-backend`
   - Environment: `development`, `staging`, `production`
   - Resource: Endpoint or operation name
   - Tags: Custom attributes

## Best Practices

### Do

- ✅ Create spans for all significant operations (service methods, database queries, external calls)
- ✅ Add meaningful attributes to spans (user ID, resource ID, operation type)
- ✅ Propagate trace context across service boundaries (HTTP, RabbitMQ)
- ✅ Record exceptions on spans when errors occur
- ✅ Use semantic conventions for common attributes
- ✅ Add events to mark important moments
- ✅ Include both traceId and spanId in service inputs
- ✅ Use `traceAsync` wrapper for automatic span management
- ✅ Set span status (OK or ERROR) appropriately
- ✅ Keep span names descriptive and consistent

### Don't

- ❌ Don't create spans for trivial operations (simple getters/setters)
- ❌ Don't forget to end spans (use `traceAsync` to avoid this)
- ❌ Don't add sensitive data to span attributes (passwords, tokens)
- ❌ Don't create too many spans (impacts performance)
- ❌ Don't forget to propagate trace context to external services
- ❌ Don't ignore errors - always record exceptions
- ❌ Don't use inconsistent span naming across the codebase
- ❌ Don't forget to configure sampling for production

## Performance Considerations

- Tracing adds minimal overhead (typically <1ms per span)
- Use sampling in production to reduce volume
- Batch span exports to reduce network calls
- Consider async processing for non-critical spans
- Monitor trace storage costs in Datadog

## Troubleshooting

### Traces not appearing in Tempo

- Verify `TEMPO_ENDPOINT` is correct
- Check Tempo is running: `curl http://localhost:4318/v1/traces`
- Verify OpenTelemetry SDK is initialized in `main.ts`
- Check for trace export errors in application logs

### Traces not appearing in Datadog

- Verify `DD_TRACE_ENABLED=true`
- Check `DD_AGENT_HOST` and `DD_TRACE_AGENT_PORT` are correct
- Verify Datadog agent is running
- Check Datadog agent logs for errors

### Broken trace context

- Ensure trace context is extracted from requests
- Verify trace context is passed to service methods
- Check trace context is propagated to external calls
- Verify RabbitMQ messages include traceId and spanId

## Related Documentation

- **Logging patterns**: See `log.md`
- **Metrics patterns**: See `metric.md`
- **Service patterns**: See `service.md`
- **Controller patterns**: See `controller.md`
- **Async patterns**: See `async.md`
