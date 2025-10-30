# NestJS Metrics Standards

This document outlines the patterns and conventions for implementing metrics collection using Prometheus and Datadog in this NestJS application.

## Overview

Metrics provide quantitative data about application performance, resource usage, and business operations. This application sends metrics to:
1. **Prometheus/Mimir** - Self-hosted metrics storage (LGTM stack)
2. **Datadog Metrics** - Cloud-based monitoring and analytics

Metrics provide observability into:
- Application performance (request rates, latency, errors)
- Resource utilization (CPU, memory, connections)
- Business metrics (users created, orders processed)
- System health (database connections, queue depth)

## Metric Types

### Counter

A cumulative metric that only increases (never decreases).

**Use cases**:
- Total HTTP requests
- Total errors
- Total users created
- Total messages processed

```typescript
// Increment by 1
metricsService.incrementCounter('integration_created_total', {
  domain: 'gmail',
  status: 'success',
});

// Increment by custom amount
metricsService.incrementCounter('bytes_processed_total', {
  operation: 'upload',
}, 1024);
```

### Gauge

A metric that can go up or down.

**Use cases**:
- Current memory usage
- Number of active connections
- Queue depth
- Cache size

```typescript
// Set to specific value
metricsService.setGauge('active_connections', 42);

// Increment
metricsService.incrementGauge('cache_size');

// Decrement
metricsService.decrementGauge('active_workers');
```

### Histogram

Samples observations and counts them in configurable buckets.

**Use cases**:
- Request duration
- Response size
- Database query time
- API call latency

```typescript
// Record observation
metricsService.recordHistogram('http_request_duration_seconds', 0.234, {
  method: 'GET',
  route: '/v1/integration',
  status: '200',
});
```

### Summary

Similar to histogram but calculates percentiles over a sliding time window.

**Use cases**:
- Request latency percentiles (p50, p95, p99)
- Response time distribution

```typescript
// Record observation
metricsService.recordSummary('request_latency_seconds', 0.156, {
  endpoint: '/v1/user',
});
```

## Setup

### Dependencies

Required packages:
```json
{
  "prom-client": "^15.0.0",
  "dd-trace": "^4.0.0"
}
```

### Environment Variables

```env
# Prometheus Configuration
PROMETHEUS_ENABLED=true
PROMETHEUS_PORT=9090
PROMETHEUS_METRICS_PATH=/metrics

# Datadog Metrics Configuration
DD_METRICS_ENABLED=true
DD_SERVICE=yew-backend
DD_ENV=development
DD_AGENT_HOST=localhost
DD_DOGSTATSD_PORT=8125

# Service Information
SERVICE_NAME=yew-backend
NODE_ENV=development
```

## Metrics Service

### Service Location

Create metrics service at `backend/src/common/metrics/metrics.service.ts`:

```typescript
import { Injectable, OnModuleInit } from '@nestjs/common';
import * as promClient from 'prom-client';
import { StatsD } from 'hot-shots';

@Injectable()
export class CustomMetricsService implements OnModuleInit {
  private readonly register: promClient.Registry;
  private readonly dogstatsd: StatsD;

  // Metric storage
  private counters: Map<string, promClient.Counter> = new Map();
  private gauges: Map<string, promClient.Gauge> = new Map();
  private histograms: Map<string, promClient.Histogram> = new Map();
  private summaries: Map<string, promClient.Summary> = new Map();

  constructor() {
    // Initialize Prometheus registry
    this.register = new promClient.Registry();

    // Add default metrics (CPU, memory, etc.)
    promClient.collectDefaultMetrics({
      register: this.register,
      prefix: 'yew_backend_',
    });

    // Initialize DogStatsD client for Datadog
    this.dogstatsd = new StatsD({
      host: process.env.DD_AGENT_HOST || 'localhost',
      port: parseInt(process.env.DD_DOGSTATSD_PORT || '8125'),
      prefix: 'yew.backend.',
      globalTags: {
        service: process.env.SERVICE_NAME || 'yew-backend',
        env: process.env.NODE_ENV || 'development',
      },
    });
  }

  onModuleInit() {
    console.log('CustomMetricsService initialized');
  }

  /**
   * Get the Prometheus registry for /metrics endpoint
   */
  getRegister(): promClient.Registry {
    return this.register;
  }

  /**
   * Increment a counter
   * @param name - Metric name
   * @param labels - Metric labels
   * @param value - Value to increment by (default: 1)
   */
  incrementCounter(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    // Prometheus
    if (!this.counters.has(name)) {
      const counter = new promClient.Counter({
        name,
        help: `Counter for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.counters.set(name, counter);
    }

    const counter = this.counters.get(name)!;
    if (labels) {
      counter.inc(labels, value);
    } else {
      counter.inc(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.increment(ddName, value, labels);
  }

  /**
   * Set a gauge to a specific value
   * @param name - Metric name
   * @param value - Value to set
   * @param labels - Metric labels
   */
  setGauge(
    name: string,
    value: number,
    labels?: Record<string, string>,
  ): void {
    // Prometheus
    if (!this.gauges.has(name)) {
      const gauge = new promClient.Gauge({
        name,
        help: `Gauge for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.gauges.set(name, gauge);
    }

    const gauge = this.gauges.get(name)!;
    if (labels) {
      gauge.set(labels, value);
    } else {
      gauge.set(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.gauge(ddName, value, labels);
  }

  /**
   * Increment a gauge
   * @param name - Metric name
   * @param labels - Metric labels
   * @param value - Value to increment by (default: 1)
   */
  incrementGauge(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    if (!this.gauges.has(name)) {
      const gauge = new promClient.Gauge({
        name,
        help: `Gauge for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.gauges.set(name, gauge);
    }

    const gauge = this.gauges.get(name)!;
    if (labels) {
      gauge.inc(labels, value);
    } else {
      gauge.inc(value);
    }

    // Datadog doesn't have increment for gauges, we need to track state
    // For now, just send the increment as a counter
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.increment(ddName, value, labels);
  }

  /**
   * Decrement a gauge
   * @param name - Metric name
   * @param labels - Metric labels
   * @param value - Value to decrement by (default: 1)
   */
  decrementGauge(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    if (!this.gauges.has(name)) {
      const gauge = new promClient.Gauge({
        name,
        help: `Gauge for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.gauges.set(name, gauge);
    }

    const gauge = this.gauges.get(name)!;
    if (labels) {
      gauge.dec(labels, value);
    } else {
      gauge.dec(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.decrement(ddName, value, labels);
  }

  /**
   * Record a histogram observation
   * @param name - Metric name
   * @param value - Observed value
   * @param labels - Metric labels
   * @param buckets - Custom buckets (optional)
   */
  recordHistogram(
    name: string,
    value: number,
    labels?: Record<string, string>,
    buckets?: number[],
  ): void {
    // Prometheus
    if (!this.histograms.has(name)) {
      const histogram = new promClient.Histogram({
        name,
        help: `Histogram for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        buckets: buckets || [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10],
        registers: [this.register],
      });
      this.histograms.set(name, histogram);
    }

    const histogram = this.histograms.get(name)!;
    if (labels) {
      histogram.observe(labels, value);
    } else {
      histogram.observe(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.histogram(ddName, value, labels);
  }

  /**
   * Record a summary observation
   * @param name - Metric name
   * @param value - Observed value
   * @param labels - Metric labels
   */
  recordSummary(
    name: string,
    value: number,
    labels?: Record<string, string>,
  ): void {
    // Prometheus
    if (!this.summaries.has(name)) {
      const summary = new promClient.Summary({
        name,
        help: `Summary for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        percentiles: [0.5, 0.9, 0.95, 0.99],
        registers: [this.register],
      });
      this.summaries.set(name, summary);
    }

    const summary = this.summaries.get(name)!;
    if (labels) {
      summary.observe(labels, value);
    } else {
      summary.observe(value);
    }

    // Datadog (use histogram for summaries)
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.histogram(ddName, value, labels);
  }

  /**
   * Time a function execution and record as histogram
   * @param name - Metric name
   * @param fn - Function to time
   * @param labels - Metric labels
   */
  async timeAsync<T>(
    name: string,
    fn: () => Promise<T>,
    labels?: Record<string, string>,
  ): Promise<T> {
    const startTime = Date.now();

    try {
      const result = await fn();
      const duration = (Date.now() - startTime) / 1000; // Convert to seconds

      this.recordHistogram(name, duration, labels);

      return result;
    } catch (error) {
      const duration = (Date.now() - startTime) / 1000;

      // Record with error label
      this.recordHistogram(name, duration, {
        ...labels,
        status: 'error',
      });

      throw error;
    }
  }

  /**
   * Close connections (cleanup)
   */
  close(): void {
    this.dogstatsd.close();
  }
}
```

### Module Setup

Create `backend/src/common/metrics/metrics.module.ts`:

```typescript
import { Module, Global } from '@nestjs/common';
import { CustomMetricsService } from './metrics.service';

@Global()
@Module({
  providers: [CustomMetricsService],
  exports: [CustomMetricsService],
})
export class MetricsModule {}
```

Import in your main AppModule:

```typescript
import { MetricsModule } from './common/metrics/metrics.module';

@Module({
  imports: [
    MetricsModule,
    // ... other modules
  ],
})
export class AppModule {}
```

### Metrics Endpoint

Create a metrics controller at `backend/src/common/metrics/metrics.controller.ts`:

```typescript
import { Controller, Get, Header } from '@nestjs/common';
import { CustomMetricsService } from './metrics.service';

@Controller()
export class MetricsController {
  constructor(private readonly metricsService: CustomMetricsService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain')
  async getMetrics(): Promise<string> {
    const register = this.metricsService.getRegister();
    return await register.metrics();
  }
}
```

Add to MetricsModule:

```typescript
@Module({
  controllers: [MetricsController],
  providers: [CustomMetricsService],
  exports: [CustomMetricsService],
})
export class MetricsModule {}
```

## Controller Patterns

### HTTP Request Metrics

Track request count, duration, and status:

```typescript
import { Controller, Get, Post, Req, Body } from '@nestjs/common';
import { CustomMetricsService } from '../../common/metrics/metrics.service';

@Controller({ version: '1', path: 'module-name' })
export class ModuleNameController {
  constructor(
    private readonly moduleNameService: ModuleNameService,
    private readonly metricsService: CustomMetricsService,
  ) {}

  @Get()
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: ModuleNameReadManyQueryDTO,
  ): Promise<ModuleNameReadManyResponseDTO> {
    const startTime = Date.now();

    try {
      const { total, results } = await this.moduleNameService.readMany({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        filter: query.filter,
        skip: query.skip,
        limit: query.limit,
        sortKey: query.sortKey,
        sortValue: query.sortValue,
      });

      // Record success metrics
      const duration = (Date.now() - startTime) / 1000;

      this.metricsService.incrementCounter('http_requests_total', {
        method: 'GET',
        route: '/v1/module-name',
        status: '200',
      });

      this.metricsService.recordHistogram('http_request_duration_seconds', duration, {
        method: 'GET',
        route: '/v1/module-name',
        status: '200',
      });

      return new ModuleNameReadManyResponseDTO({
        query,
        total,
        results,
      });
    } catch (error) {
      // Record error metrics
      const duration = (Date.now() - startTime) / 1000;

      this.metricsService.incrementCounter('http_requests_total', {
        method: 'GET',
        route: '/v1/module-name',
        status: '500',
      });

      this.metricsService.recordHistogram('http_request_duration_seconds', duration, {
        method: 'GET',
        route: '/v1/module-name',
        status: '500',
      });

      this.metricsService.incrementCounter('http_errors_total', {
        method: 'GET',
        route: '/v1/module-name',
        error_type: error.constructor.name,
      });

      throw error;
    }
  }

  @Post()
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: ModuleNameCreateOneBodyDTO,
  ): Promise<ModuleNameCreateOneResponseDTO> {
    return await this.metricsService.timeAsync(
      'http_request_duration_seconds',
      async () => {
        const result = await this.moduleNameService.createOne({
          user: req.user,
          requestId: req.requestId,
          userId: req.user?._id,
          name: body.name,
        });

        // Business metric
        this.metricsService.incrementCounter('module_name_created_total', {
          user_id: req.user?._id || 'anonymous',
        });

        this.metricsService.incrementCounter('http_requests_total', {
          method: 'POST',
          route: '/v1/module-name',
          status: '201',
        });

        return new ModuleNameCreateOneResponseDTO({ result });
      },
      {
        method: 'POST',
        route: '/v1/module-name',
      },
    );
  }
}
```

## Service Patterns

### Service Method Metrics

Track service method execution:

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { CustomMetricsService } from '../../common/metrics/metrics.service';

@Injectable()
export class ModuleNameService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly metricsService: CustomMetricsService,
  ) {}

  async readMany(
    values: ModuleNameReadManyInput,
  ): Promise<ModuleNameReadManyOutput> {
    return await this.metricsService.timeAsync(
      'service_method_duration_seconds',
      async () => {
        const context = {
          module: 'ModuleNameService',
          method: 'readMany',
          requestId: values.requestId,
          userId: values.userId,
        };

        this.logger.logWithContext('Starting readMany', context);

        try {
          // Track database query time
          const entities = await this.metricsService.timeAsync(
            'database_query_duration_seconds',
            async () => {
              return await this.repository.find({
                where: values.filter,
                skip: values.skip,
                take: values.limit,
              });
            },
            {
              operation: 'SELECT',
              table: 'module_names',
            },
          );

          const results = entities.map(entity => this.toModuleName(entity));

          // Record result count
          this.metricsService.recordHistogram('query_result_count', results.length, {
            operation: 'readMany',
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
          this.metricsService.incrementCounter('service_errors_total', {
            service: 'ModuleNameService',
            method: 'readMany',
            error_type: error.constructor.name,
          });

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
      {
        service: 'ModuleNameService',
        method: 'readMany',
      },
    );
  }

  async createOne(
    values: ModuleNameCreateOneInput,
  ): Promise<ModuleName> {
    const startTime = Date.now();

    try {
      // Validation
      if (!values.name || values.name.trim() === '') {
        this.metricsService.incrementCounter('validation_errors_total', {
          service: 'ModuleNameService',
          method: 'createOne',
          field: 'name',
        });
        throw new ValidationError('Name is required');
      }

      // Create entity
      const entity = this.repository.create({
        name: values.name,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await this.repository.save(entity);

      // Record creation metric
      this.metricsService.incrementCounter('module_name_created_total', {
        status: 'success',
      });

      // Record duration
      const duration = (Date.now() - startTime) / 1000;
      this.metricsService.recordHistogram('service_method_duration_seconds', duration, {
        service: 'ModuleNameService',
        method: 'createOne',
        status: 'success',
      });

      return this.toModuleName(entity);
    } catch (error) {
      const duration = (Date.now() - startTime) / 1000;

      this.metricsService.incrementCounter('module_name_created_total', {
        status: 'error',
      });

      this.metricsService.recordHistogram('service_method_duration_seconds', duration, {
        service: 'ModuleNameService',
        method: 'createOne',
        status: 'error',
      });

      throw error;
    }
  }
}
```

### Database Metrics

Track database operations:

```typescript
// Track connection pool
this.metricsService.setGauge('database_connections_active', activeCount);
this.metricsService.setGauge('database_connections_idle', idleCount);

// Track query performance
await this.metricsService.timeAsync(
  'database_query_duration_seconds',
  async () => {
    return await this.repository.query(sql);
  },
  {
    operation: 'SELECT',
    table: 'users',
  },
);

// Track query count
this.metricsService.incrementCounter('database_queries_total', {
  operation: 'INSERT',
  table: 'orders',
  status: 'success',
});
```

### Cache Metrics

Track cache performance:

```typescript
// Cache hit
this.metricsService.incrementCounter('cache_operations_total', {
  operation: 'get',
  result: 'hit',
  cache: 'redis',
});

// Cache miss
this.metricsService.incrementCounter('cache_operations_total', {
  operation: 'get',
  result: 'miss',
  cache: 'redis',
});

// Cache size
this.metricsService.setGauge('cache_size_bytes', sizeInBytes, {
  cache: 'redis',
});

// Cache evictions
this.metricsService.incrementCounter('cache_evictions_total', {
  cache: 'redis',
  reason: 'ttl_expired',
});
```

## RabbitMQ Metrics

### Message Processing

```typescript
@EventPattern('moduleName.created')
async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  const channel = context.getChannelRef();
  const originalMsg = context.getMessage();

  const startTime = Date.now();

  try {
    await this.moduleNameService.processCreatedEvent(data);

    const duration = (Date.now() - startTime) / 1000;

    // Record success metrics
    this.metricsService.incrementCounter('rabbitmq_messages_processed_total', {
      event: 'moduleName.created',
      status: 'success',
    });

    this.metricsService.recordHistogram('rabbitmq_message_processing_duration_seconds', duration, {
      event: 'moduleName.created',
      status: 'success',
    });

    channel.ack(originalMsg);
  } catch (error) {
    const duration = (Date.now() - startTime) / 1000;

    // Record error metrics
    this.metricsService.incrementCounter('rabbitmq_messages_processed_total', {
      event: 'moduleName.created',
      status: 'error',
    });

    this.metricsService.recordHistogram('rabbitmq_message_processing_duration_seconds', duration, {
      event: 'moduleName.created',
      status: 'error',
    });

    this.metricsService.incrementCounter('rabbitmq_message_errors_total', {
      event: 'moduleName.created',
      error_type: error.constructor.name,
    });

    channel.nack(originalMsg, false, false);
  }
}
```

### Queue Metrics

```typescript
// Queue depth
this.metricsService.setGauge('rabbitmq_queue_depth', queueDepth, {
  queue: 'module_name_events',
});

// Messages published
this.metricsService.incrementCounter('rabbitmq_messages_published_total', {
  event: 'moduleName.created',
});

// Messages consumed
this.metricsService.incrementCounter('rabbitmq_messages_consumed_total', {
  event: 'moduleName.created',
});
```

## Business Metrics

Track domain-specific metrics:

```typescript
// User registration
this.metricsService.incrementCounter('users_registered_total', {
  source: 'web',
  plan: 'free',
});

// Order processing
this.metricsService.incrementCounter('orders_processed_total', {
  status: 'completed',
  payment_method: 'credit_card',
});

this.metricsService.recordHistogram('order_value_dollars', orderTotal, {
  currency: 'USD',
  category: 'electronics',
});

// Integration usage
this.metricsService.incrementCounter('integration_operations_total', {
  domain: 'gmail',
  operation: 'send_email',
  status: 'success',
});

// API calls
this.metricsService.incrementCounter('external_api_calls_total', {
  service: 'stripe',
  endpoint: 'create_payment',
  status: 'success',
});
```

## Metric Naming Conventions

### Format

Use snake_case with descriptive names:

```
{namespace}_{subsystem}_{name}_{unit}_{suffix}
```

**Examples**:
- `http_requests_total` - Total HTTP requests (counter)
- `http_request_duration_seconds` - HTTP request duration (histogram)
- `database_connections_active` - Active database connections (gauge)
- `cache_hit_ratio` - Cache hit ratio (gauge)

### Suffixes

- `_total` - Counters
- `_seconds` - Duration/time metrics
- `_bytes` - Size metrics
- `_ratio` - Ratios (0.0 to 1.0)
- `_count` - Current count (gauge)

### Labels

Use consistent label names:

```typescript
// Good labels
{
  method: 'GET',
  route: '/v1/integration',
  status: '200',
  user_id: 'user-123',
  service: 'IntegrationService',
}

// Avoid high-cardinality labels
{
  // Bad: unique per request
  request_id: 'req-12345',
  timestamp: '2025-10-28T10:00:00Z',

  // Good: bounded values
  status: '200',
  method: 'GET',
}
```

## Common Metrics

### RED Method (Requests, Errors, Duration)

```typescript
// Requests - Rate of requests
this.metricsService.incrementCounter('http_requests_total', {
  method: 'GET',
  route: '/v1/integration',
  status: '200',
});

// Errors - Rate of failed requests
this.metricsService.incrementCounter('http_errors_total', {
  method: 'GET',
  route: '/v1/integration',
  error_type: 'IntegrationNotFoundError',
});

// Duration - Time per request
this.metricsService.recordHistogram('http_request_duration_seconds', duration, {
  method: 'GET',
  route: '/v1/integration',
});
```

### USE Method (Utilization, Saturation, Errors)

```typescript
// Utilization - % of resource in use
this.metricsService.setGauge('cpu_utilization_ratio', cpuUsage / cpuTotal);

// Saturation - Degree of overload
this.metricsService.setGauge('thread_pool_queue_depth', queuedTasks);

// Errors - Error events
this.metricsService.incrementCounter('disk_errors_total');
```

## Viewing Metrics

### Prometheus/Grafana

1. Access Grafana at `http://localhost:3000`
2. Create a new dashboard
3. Add panel with PromQL query:

```promql
# Request rate
rate(http_requests_total[5m])

# Error rate
rate(http_errors_total[5m])

# 95th percentile latency
histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))

# Active connections
database_connections_active

# Cache hit ratio
sum(rate(cache_operations_total{result="hit"}[5m])) / sum(rate(cache_operations_total[5m]))
```

### Datadog

1. Go to https://app.datadoghq.com/metric/explorer
2. Filter by:
   - Metric: `yew.backend.*`
   - Service: `yew-backend`
   - Environment: `development`, `staging`, `production`
3. Create dashboards and monitors

## Alerting

### Prometheus Alerts

Create alert rules in `prometheus-alerts.yml`:

```yaml
groups:
  - name: yew_backend_alerts
    interval: 30s
    rules:
      - alert: HighErrorRate
        expr: rate(http_errors_total[5m]) > 0.05
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: High error rate detected
          description: Error rate is {{ $value }} errors/sec

      - alert: HighLatency
        expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 1.0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: High latency detected
          description: 95th percentile latency is {{ $value }}s

      - alert: DatabaseConnectionPoolExhausted
        expr: database_connections_active >= database_connections_max * 0.9
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: Database connection pool nearly exhausted
```

## Best Practices

### Do

- ✅ Use counters for totals that only increase
- ✅ Use gauges for values that can go up and down
- ✅ Use histograms for latency and size measurements
- ✅ Include meaningful labels (method, route, status)
- ✅ Follow naming conventions (snake_case, descriptive names)
- ✅ Use the `timeAsync` helper for automatic duration tracking
- ✅ Record both success and error metrics
- ✅ Track RED metrics for all services (Rate, Errors, Duration)
- ✅ Expose /metrics endpoint for Prometheus scraping
- ✅ Add business metrics for domain-specific operations

### Don't

- ❌ Don't use high-cardinality labels (request IDs, timestamps)
- ❌ Don't create too many metrics (impacts memory)
- ❌ Don't use gauges for totals (use counters)
- ❌ Don't forget to add units in metric names (_seconds, _bytes)
- ❌ Don't add sensitive data to metric labels
- ❌ Don't use inconsistent label names across metrics
- ❌ Don't forget to send metrics to both Prometheus and Datadog
- ❌ Don't create metrics without documentation

## Performance Considerations

- Metrics collection has minimal overhead (<1ms per metric)
- Use labels wisely - high cardinality increases memory usage
- Default metrics (CPU, memory) are collected automatically
- Histogram buckets should match your latency distribution
- Consider metric retention policies for long-term storage

## Troubleshooting

### Metrics not appearing in Prometheus

- Verify `/metrics` endpoint is accessible: `curl http://localhost:3000/metrics`
- Check Prometheus configuration includes your service
- Verify `PROMETHEUS_ENABLED=true`
- Check for metric registration errors in logs

### Metrics not appearing in Datadog

- Verify `DD_METRICS_ENABLED=true`
- Check `DD_AGENT_HOST` and `DD_DOGSTATSD_PORT` are correct
- Verify Datadog agent is running
- Check DogStatsD is enabled in agent configuration

### High memory usage

- Reduce number of labels (high cardinality)
- Limit metric creation (reuse existing metrics)
- Check for metric leaks (metrics not being garbage collected)

## Related Documentation

- **Logging patterns**: See `log.md`
- **Tracing patterns**: See `trace.md`
- **Service patterns**: See `service.md`
- **Controller patterns**: See `controller.md`
