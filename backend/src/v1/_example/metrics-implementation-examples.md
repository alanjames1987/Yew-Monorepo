# Metrics Implementation Examples

This document provides practical examples of how to implement metrics in your services using the helper functions and patterns.

## Database Query Tracking

### Example: User Repository

```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { trackDatabaseQuery } from '../../common/metrics/database.interceptor';
import { UserEntity } from './entities/user.entity';

@Injectable()
export class UserRepository {
  constructor(
    @InjectRepository(UserEntity)
    private readonly repository: Repository<UserEntity>,
    private readonly metricsService: CustomMetricsService,
  ) {}

  async findOne(id: string): Promise<UserEntity | null> {
    return await trackDatabaseQuery(
      this.metricsService,
      'SELECT',
      'users',
      async () => {
        return await this.repository.findOne({ where: { id } });
      },
    );
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    return await trackDatabaseQuery(
      this.metricsService,
      'SELECT',
      'users',
      async () => {
        return await this.repository.findOne({ where: { email } });
      },
    );
  }

  async create(data: Partial<UserEntity>): Promise<UserEntity> {
    return await trackDatabaseQuery(
      this.metricsService,
      'INSERT',
      'users',
      async () => {
        const entity = this.repository.create(data);
        return await this.repository.save(entity);
      },
    );
  }

  async update(id: string, data: Partial<UserEntity>): Promise<UserEntity> {
    return await trackDatabaseQuery(
      this.metricsService,
      'UPDATE',
      'users',
      async () => {
        await this.repository.update(id, data);
        return await this.repository.findOne({ where: { id } });
      },
    );
  }

  async delete(id: string): Promise<void> {
    return await trackDatabaseQuery(
      this.metricsService,
      'DELETE',
      'users',
      async () => {
        await this.repository.softDelete(id);
      },
    );
  }
}
```

### Metrics Produced

- `database_queries_total{operation="SELECT", table="users", status="success"}` - Counter
- `database_query_duration_seconds{operation="SELECT", table="users", status="success"}` - Histogram
- `database_slow_queries_total{operation="SELECT", table="users"}` - Counter (for queries > 1s)
- `database_query_errors_total{operation="SELECT", table="users", error_type="QueryFailedError"}` - Counter

---

## Cache Operations Tracking

### Example: Cache Service Wrapper

```typescript
import { Injectable } from '@nestjs/common';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { trackCacheOperation } from '../../common/metrics/database.interceptor';

@Injectable()
export class CacheService {
  // Assume Redis client is injected
  // private readonly redis: Redis;

  constructor(private readonly metricsService: CustomMetricsService) {}

  async get<T>(key: string): Promise<T | null> {
    return await trackCacheOperation(
      this.metricsService,
      'get',
      'redis',
      async () => {
        // const value = await this.redis.get(key);
        // return value ? JSON.parse(value) : null;
        return null; // Placeholder
      },
    );
  }

  async set(key: string, value: any, ttl?: number): Promise<void> {
    return await trackCacheOperation(
      this.metricsService,
      'set',
      'redis',
      async () => {
        // const serialized = JSON.stringify(value);
        // if (ttl) {
        //   await this.redis.setex(key, ttl, serialized);
        // } else {
        //   await this.redis.set(key, serialized);
        // }
      },
    );
  }

  async delete(key: string): Promise<void> {
    return await trackCacheOperation(
      this.metricsService,
      'delete',
      'redis',
      async () => {
        // await this.redis.del(key);
      },
    );
  }

  /**
   * Example: Cache-aside pattern with metrics
   */
  async getOrFetch<T>(
    key: string,
    fetchFn: () => Promise<T>,
    ttl: number = 3600,
  ): Promise<T> {
    // Try cache first
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    // Cache miss - fetch from source
    const value = await fetchFn();

    // Store in cache
    await this.set(key, value, ttl);

    return value;
  }
}
```

### Metrics Produced

- `cache_operations_total{operation="get", result="hit", cache="redis"}` - Counter
- `cache_operations_total{operation="get", result="miss", cache="redis"}` - Counter
- `cache_operation_duration_seconds{operation="get", cache="redis"}` - Histogram

### Using Cache Service

```typescript
@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly cacheService: CacheService,
  ) {}

  async getUserById(id: string): Promise<User> {
    return await this.cacheService.getOrFetch(
      `user:${id}`,
      async () => {
        return await this.userRepository.findOne(id);
      },
      3600, // 1 hour TTL
    );
  }
}
```

---

## External API Call Tracking

### Example: Stripe Service

```typescript
import { Injectable } from '@nestjs/common';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { trackExternalAPICall } from '../../common/metrics/database.interceptor';

@Injectable()
export class StripeService {
  constructor(private readonly metricsService: CustomMetricsService) {}

  async createPayment(amount: number, currency: string): Promise<any> {
    return await trackExternalAPICall(
      this.metricsService,
      'stripe',
      'create_payment',
      async () => {
        // const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
        // return await stripe.paymentIntents.create({
        //   amount,
        //   currency,
        // });
        return {}; // Placeholder
      },
    );
  }

  async createCustomer(email: string): Promise<any> {
    return await trackExternalAPICall(
      this.metricsService,
      'stripe',
      'create_customer',
      async () => {
        // const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
        // return await stripe.customers.create({ email });
        return {}; // Placeholder
      },
    );
  }

  async refundPayment(paymentIntentId: string): Promise<any> {
    return await trackExternalAPICall(
      this.metricsService,
      'stripe',
      'refund_payment',
      async () => {
        // const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
        // return await stripe.refunds.create({
        //   payment_intent: paymentIntentId,
        // });
        return {}; // Placeholder
      },
    );
  }
}
```

### Metrics Produced

- `external_api_calls_total{service="stripe", endpoint="create_payment", status="success"}` - Counter
- `external_api_call_duration_seconds{service="stripe", endpoint="create_payment", status="success"}` - Histogram
- `external_api_errors_total{service="stripe", endpoint="create_payment", error_type="StripeAPIError", status_code="400"}` - Counter

---

## Business Metrics Tracking

### Example: User Service with Business Metrics

```typescript
import { Injectable } from '@nestjs/common';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { CustomTracingService } from '../../common/tracing/tracing.service';

@Injectable()
export class UserService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracingService: CustomTracingService,
    private readonly metricsService: CustomMetricsService,
    private readonly userRepository: UserRepository,
  ) {}

  async createUser(data: CreateUserInput): Promise<User> {
    return await this.tracingService.traceAsync(
      'UserService.createUser',
      async (span) => {
        try {
          const user = await this.userRepository.create(data);

          // Business metric: User registered
          this.metricsService.incrementCounter('users_registered_total', {
            source: data.source || 'web',
            plan: data.plan || 'free',
            status: 'success',
          });

          // Business metric: Set active user count
          const activeCount = await this.getActiveUserCount();
          this.metricsService.setGauge('users_active_count', activeCount);

          span.setAttributes({
            'user.id': user.id,
            'user.plan': data.plan,
          });

          return user;
        } catch (error) {
          // Business metric: Failed registration
          this.metricsService.incrementCounter('users_registered_total', {
            source: data.source || 'web',
            plan: data.plan || 'free',
            status: 'error',
          });

          throw error;
        }
      },
    );
  }

  async login(email: string, password: string): Promise<User> {
    const startTime = Date.now();

    try {
      const user = await this.userRepository.findByEmail(email);

      if (!user) {
        // Metric: Login attempt failed - user not found
        this.metricsService.incrementCounter('user_login_attempts_total', {
          method: 'password',
          status: 'failed',
          reason: 'user_not_found',
        });
        throw new Error('User not found');
      }

      const isValid = await user.verifyPassword(password);

      if (!isValid) {
        // Metric: Login attempt failed - invalid password
        this.metricsService.incrementCounter('user_login_attempts_total', {
          method: 'password',
          status: 'failed',
          reason: 'invalid_password',
        });
        throw new Error('Invalid password');
      }

      // Update last login
      await this.userRepository.update(user.id, {
        lastLoginAt: new Date(),
      });

      // Metric: Login successful
      this.metricsService.incrementCounter('user_login_attempts_total', {
        method: 'password',
        status: 'success',
      });

      // Metric: Login duration
      const duration = (Date.now() - startTime) / 1000;
      this.metricsService.recordHistogram('user_login_duration_seconds', duration, {
        method: 'password',
        status: 'success',
      });

      return user;
    } catch (error) {
      const duration = (Date.now() - startTime) / 1000;
      this.metricsService.recordHistogram('user_login_duration_seconds', duration, {
        method: 'password',
        status: 'failed',
      });

      throw error;
    }
  }

  private async getActiveUserCount(): Promise<number> {
    // Example: Count users who logged in within last 24 hours
    // return await this.userRepository.count({
    //   where: {
    //     lastLoginAt: MoreThan(new Date(Date.now() - 24 * 60 * 60 * 1000)),
    //   },
    // });
    return 0; // Placeholder
  }
}
```

---

## Health Monitoring Usage

### Example: Using HealthService

```typescript
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { HealthService } from '../../common/health/health.service';

@Injectable()
export class MonitoringService {
  constructor(private readonly healthService: HealthService) {}

  /**
   * Monitor database connection pool every 30 seconds
   */
  @Cron('*/30 * * * * *')
  async monitorDatabasePool() {
    // Get pool stats from your database connection
    // const pool = await this.dataSource.driver.pool;

    const poolStats = {
      active: 5,   // pool.activeCount
      idle: 15,    // pool.idleCount
      waiting: 0,  // pool.waitingCount
      max: 20,     // pool.maxConnections
    };

    this.healthService.trackDatabasePoolStats(poolStats);
  }

  /**
   * Monitor cache stats every minute
   */
  @Cron('0 * * * * *')
  async monitorCache() {
    // Get cache stats from Redis
    // const info = await this.redis.info('stats');

    const cacheStats = {
      size: 1024000,      // Cache size in bytes
      hits: 10000,        // Total cache hits
      misses: 2000,       // Total cache misses
      evictions: 100,     // Total evictions
    };

    this.healthService.trackCacheStats(cacheStats);
  }

  /**
   * Monitor RabbitMQ queues every minute
   */
  @Cron('0 * * * * *')
  async monitorQueues() {
    // Get queue stats from RabbitMQ management API
    const queues = ['integration_events', 'user_notifications'];

    for (const queue of queues) {
      // const stats = await this.rabbitMQClient.getQueueStats(queue);

      const queueStats = {
        depth: 150,        // Total messages in queue
        consumers: 2,      // Active consumers
        ready: 100,        // Messages ready to be delivered
        unacked: 50,       // Messages delivered but not acked
      };

      this.healthService.trackQueueStats(queue, queueStats);
    }
  }

  /**
   * Monitor business KPIs daily
   */
  @Cron('0 0 * * * *')
  async monitorBusinessMetrics() {
    // Track daily active users
    const dailyActiveUsers = await this.getUserCount('daily');
    this.healthService.trackBusinessMetric('daily_active_users', dailyActiveUsers);

    // Track monthly active users
    const monthlyActiveUsers = await this.getUserCount('monthly');
    this.healthService.trackBusinessMetric('monthly_active_users', monthlyActiveUsers);

    // Track total integrations
    const totalIntegrations = await this.getIntegrationCount();
    this.healthService.trackBusinessMetric('total_integrations', totalIntegrations);
  }

  private async getUserCount(period: 'daily' | 'monthly'): Promise<number> {
    // Implementation
    return 0;
  }

  private async getIntegrationCount(): Promise<number> {
    // Implementation
    return 0;
  }
}
```

---

## RabbitMQ Handler Metrics

### Example: Integration Event Handler with Metrics

```typescript
import { Controller, Inject } from '@nestjs/common';
import { EventPattern, Payload, Ctx, RmqContext } from '@nestjs/microservices';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { IntegrationService } from './integration.service';

@Controller()
export class IntegrationHandler {
  constructor(
    private readonly integrationService: IntegrationService,
    private readonly metricsService: CustomMetricsService,
  ) {}

  @EventPattern('integration.created')
  async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();
    const startTime = Date.now();

    try {
      console.log('Received integration.created event:', data);

      await this.integrationService.processCreatedEvent(data);

      const duration = (Date.now() - startTime) / 1000;

      // Metrics: Successful processing
      this.metricsService.incrementCounter('rabbitmq_messages_processed_total', {
        queue: 'integration_events',
        event: 'integration.created',
        status: 'success',
      });

      this.metricsService.recordHistogram('rabbitmq_message_processing_duration_seconds', duration, {
        queue: 'integration_events',
        event: 'integration.created',
        status: 'success',
      });

      channel.ack(originalMsg);
    } catch (error) {
      const duration = (Date.now() - startTime) / 1000;

      console.error('Error processing integration.created event:', error);

      // Metrics: Failed processing
      this.metricsService.incrementCounter('rabbitmq_messages_processed_total', {
        queue: 'integration_events',
        event: 'integration.created',
        status: 'error',
      });

      this.metricsService.recordHistogram('rabbitmq_message_processing_duration_seconds', duration, {
        queue: 'integration_events',
        event: 'integration.created',
        status: 'error',
      });

      this.metricsService.incrementCounter('rabbitmq_message_errors_total', {
        queue: 'integration_events',
        event: 'integration.created',
        error_type: error.constructor.name,
      });

      channel.nack(originalMsg, false, false);
    }
  }
}
```

---

## Summary

### Automatic Metrics (No code needed)
- ✅ HTTP request/response metrics (MetricsInterceptor)
- ✅ Trace context extraction (TracingInterceptor)
- ✅ Response enrichment (ResponseInterceptor)
- ✅ Node.js process metrics (prom-client defaults)

### Manual Metrics (Using helper functions)
- ⚠️ Database queries - Use `trackDatabaseQuery()`
- ⚠️ Cache operations - Use `trackCacheOperation()`
- ⚠️ External APIs - Use `trackExternalAPICall()`
- ⚠️ Business metrics - Use `metricsService.incrementCounter()` / `setGauge()`
- ⚠️ Health checks - Use `HealthService.trackXXXStats()`
- ⚠️ Queue metrics - Track in handlers manually

### Key Patterns

1. **Wrap operations** - Use helper functions to wrap database/cache/API calls
2. **Track duration** - Always measure operation duration
3. **Track success/failure** - Record both paths with appropriate labels
4. **Track business events** - Increment counters for important business operations
5. **Periodic monitoring** - Use cron jobs to track gauges (pool size, queue depth, etc.)

### Next Steps

1. Add `trackDatabaseQuery()` to all repository methods
2. Wrap cache operations with `trackCacheOperation()`
3. Wrap external API calls with `trackExternalAPICall()`
4. Add business metrics to service methods
5. Set up cron jobs for health monitoring
6. Import `HealthModule` in AppModule
