import {
  Inject,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { default as RedisClient } from 'ioredis';
import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import { promises as fs, constants as fsConstants } from 'fs';
import * as path from 'path';
import * as argon2 from 'argon2';

import { CustomMetricsService } from '../metrics/metrics.service';
import { CustomLoggerService } from '../logger/logger.service';
import { IntegrationLoaderService } from '../integration-loader/integration-loader.service';
import { FullStatusResponseDTO } from './dto/response.dto';
import {
  POSTGRES_URL,
  POSTGRES_PASSWORD,
  OPENSEARCH_HOST,
  OPENSEARCH_PORT,
  OPENSEARCH_PASSWORD,
  OPENSEARCH_INDEX,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  REDIS_PASSWORD,
  SESSION_SECRET,
} from '../config/secrets';

export interface HealthCheckResult {
  healthy: boolean;
  latency?: number;
  error?: string;
}

export interface ComponentHealth {
  component: string;
  healthy: boolean;
  latency?: number;
  error?: string;
  timestamp: Date;
}

/**
 * Health check service that monitors various application components
 * and exports health metrics to Prometheus/Datadog
 */
@Injectable()
export class HealthService implements OnModuleInit, OnModuleDestroy {
  private healthCheckInterval: NodeJS.Timeout;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject('REDIS_CLIENT') private readonly redisClient: RedisClient,
    @Inject('OPENSEARCH_CLIENT')
    private readonly openSearchClient: OpenSearchClient,
    private readonly integrationLoaderService: IntegrationLoaderService,
    private readonly metricsService: CustomMetricsService,
    private readonly logger: CustomLoggerService,
  ) {}

  onModuleInit() {
    // Start periodic health checks every 30 seconds
    this.healthCheckInterval = setInterval(() => {
      this.performHealthChecks().catch((error) => {
        this.logger.errorWithContext(
          'Error performing health checks',
          error instanceof Error ? error.stack || '' : String(error),
          {
            module: 'HealthService',
            method: 'performHealthChecks',
            error: error instanceof Error ? error.message : String(error),
          },
        );
      });
    }, 30000);

    // Perform initial health check
    this.performHealthChecks().catch((error) => {
      this.logger.errorWithContext(
        'Error performing initial health check',
        error instanceof Error ? error.stack || '' : String(error),
        {
          module: 'HealthService',
          method: 'onModuleInit',
          error: error instanceof Error ? error.message : String(error),
        },
      );
    });

    // Record application startup
    this.metricsService.setGauge('application_uptime_seconds', 0);
    this.metricsService.setGauge('application_version_info', 1, {
      version: process.env.APP_VERSION || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
    });
  }

  onModuleDestroy() {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
  }

  /**
   * Perform health checks on all components
   */
  async performHealthChecks(): Promise<ComponentHealth[]> {
    const checks: Promise<ComponentHealth>[] = [
      this.checkDatabase(),
      this.checkCache(),
      this.checkFileSystem(),
    ];

    const results = await Promise.allSettled(checks);

    const healthResults: ComponentHealth[] = results.map((result, index) => {
      if (result.status === 'fulfilled') {
        return result.value;
      } else {
        const componentNames = ['database', 'cache', 'filesystem'];
        return {
          component: componentNames[index],
          healthy: false,
          error: result.reason?.message || 'Unknown error',
          timestamp: new Date(),
        };
      }
    });

    // Record health metrics
    healthResults.forEach((health) => {
      this.metricsService.setGauge(
        'application_health_status',
        health.healthy ? 1 : 0,
        {
          component: health.component,
        },
      );

      if (health.latency) {
        this.metricsService.recordHistogram(
          'health_check_duration_seconds',
          health.latency,
          {
            component: health.component,
          },
        );
      }
    });

    // Record overall health
    const allHealthy = healthResults.every((h) => h.healthy);
    this.metricsService.setGauge(
      'application_health_status',
      allHealthy ? 1 : 0,
      {
        component: 'overall',
      },
    );

    // Update uptime
    this.metricsService.setGauge(
      'application_uptime_seconds',
      process.uptime(),
    );

    return healthResults;
  }

  /**
   * Check database health
   */
  async checkDatabase(): Promise<ComponentHealth> {
    const startTime = Date.now();

    try {
      await this.dataSource.query('SELECT 1');

      const latency = (Date.now() - startTime) / 1000;

      return {
        component: 'database',
        healthy: true,
        latency,
        timestamp: new Date(),
      };
    } catch (error) {
      const latency = (Date.now() - startTime) / 1000;

      return {
        component: 'database',
        healthy: false,
        latency,
        error: error instanceof Error ? error.message : String(error),
        timestamp: new Date(),
      };
    }
  }

  /**
   * Check cache (Redis) health
   */
  async checkCache(): Promise<ComponentHealth> {
    const startTime = Date.now();

    try {
      await this.redisClient.ping();

      const latency = (Date.now() - startTime) / 1000;

      return {
        component: 'cache',
        healthy: true,
        latency,
        timestamp: new Date(),
      };
    } catch (error) {
      const latency = (Date.now() - startTime) / 1000;

      return {
        component: 'cache',
        healthy: false,
        latency,
        error: error instanceof Error ? error.message : String(error),
        timestamp: new Date(),
      };
    }
  }

  /**
   * Check file system health
   */
  async checkFileSystem(): Promise<ComponentHealth> {
    const startTime = Date.now();

    try {
      // Check if integration directory is readable
      const integrationPath = path.join(__dirname, '../../integration');
      await fs.access(integrationPath, fsConstants.R_OK);

      const latency = (Date.now() - startTime) / 1000;

      return {
        component: 'filesystem',
        healthy: true,
        latency,
        timestamp: new Date(),
      };
    } catch (error) {
      const latency = (Date.now() - startTime) / 1000;

      return {
        component: 'filesystem',
        healthy: false,
        latency,
        error: error instanceof Error ? error.message : String(error),
        timestamp: new Date(),
      };
    }
  }

  /**
   * Argon2-hashes a secret value for /health/status - lets a caller
   * confirm a secret is set and matches what's expected without ever
   * exposing the raw value. Empty string for an unset/unhashable value,
   * same fallback the old /secretcheck used.
   */
  private async hashSecret(value: string | undefined): Promise<string> {
    if (!value) {
      return '';
    }

    try {
      return await argon2.hash(value);
    } catch {
      return '';
    }
  }

  /**
   * Check OpenSearch health - mirrors checkDatabase()/checkCache() but
   * for the OPENSEARCH_CLIENT, used by /health/status.
   */
  private async checkOpenSearch(): Promise<{
    healthy: boolean;
    latency: number;
  }> {
    const startTime = Date.now();

    try {
      await this.openSearchClient.ping();

      return { healthy: true, latency: (Date.now() - startTime) / 1000 };
    } catch {
      return { healthy: false, latency: (Date.now() - startTime) / 1000 };
    }
  }

  /**
   * Full status for /health/status - combines live database/cache checks,
   * the integration loader's actual registered integrations, and hashed
   * secrets, all in one on-demand call. Not run on the 30s interval above -
   * only computed when something requests /health/status.
   */
  async getFullStatus(): Promise<FullStatusResponseDTO> {
    const [postgresCheck, opensearchCheck] = await Promise.all([
      this.checkDatabase(),
      this.checkOpenSearch(),
    ]);

    const databases = [
      {
        name: 'postgres',
        healthy: postgresCheck.healthy,
        latency: postgresCheck.latency,
        database: String(this.dataSource.options.database),
        isInitialized: this.dataSource.isInitialized,
        connectionHash: await this.hashSecret(POSTGRES_URL),
        passwordHash: await this.hashSecret(POSTGRES_PASSWORD),
      },
      {
        name: 'opensearch',
        healthy: opensearchCheck.healthy,
        latency: opensearchCheck.latency,
        index: OPENSEARCH_INDEX,
        connectionHash: await this.hashSecret(
          `${OPENSEARCH_HOST}:${OPENSEARCH_PORT}`,
        ),
        passwordHash: await this.hashSecret(OPENSEARCH_PASSWORD),
      },
    ];

    const ready = databases.every((database) => database.healthy);

    const integrationMap = this.integrationLoaderService.getAll();
    const integrations = Object.entries(integrationMap).map(
      ([domain, integration]) => ({
        domain,
        version: integration.manifest.version,
        authType: integration.manifest.authType || 'credentials',
      }),
    );

    return {
      status: ready ? 'healthy' : 'unhealthy',
      live: true,
      ready,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.APP_VERSION || '1.0.0',
      databases: {
        count: databases.length,
        databases,
      },
      integrations: {
        registeredCount: integrations.length,
        integrations,
      },
      secrets: {
        googleClientIdHash: await this.hashSecret(GOOGLE_CLIENT_ID),
        googleClientSecretHash: await this.hashSecret(GOOGLE_CLIENT_SECRET),
        redisPasswordHash: await this.hashSecret(REDIS_PASSWORD),
        sessionSecretHash: await this.hashSecret(SESSION_SECRET),
      },
    };
  }

  /**
   * Track database connection pool stats
   * Call this periodically or when pool stats change
   */
  trackDatabasePoolStats(stats: {
    active: number;
    idle: number;
    waiting: number;
    max: number;
  }): void {
    this.metricsService.setGauge('database_connections_active', stats.active, {
      database: 'postgresql',
    });

    this.metricsService.setGauge('database_connections_idle', stats.idle, {
      database: 'postgresql',
    });

    this.metricsService.setGauge(
      'database_connections_waiting',
      stats.waiting,
      {
        database: 'postgresql',
      },
    );

    this.metricsService.setGauge('database_connections_max', stats.max, {
      database: 'postgresql',
    });

    // Calculate utilization percentage
    const utilization = stats.active / stats.max;
    this.metricsService.setGauge(
      'database_connection_pool_utilization',
      utilization,
      {
        database: 'postgresql',
      },
    );
  }

  /**
   * Track cache stats
   * Call this periodically to monitor cache health
   */
  trackCacheStats(stats: {
    size: number;
    hits: number;
    misses: number;
    evictions: number;
  }): void {
    this.metricsService.setGauge('cache_size_bytes', stats.size, {
      cache: 'redis',
    });

    // Calculate hit ratio
    const total = stats.hits + stats.misses;
    if (total > 0) {
      const hitRatio = stats.hits / total;
      this.metricsService.setGauge('cache_hit_ratio', hitRatio, {
        cache: 'redis',
      });
    }

    this.metricsService.setGauge('cache_evictions_total', stats.evictions, {
      cache: 'redis',
    });
  }

  /**
   * Track business metrics
   */
  trackBusinessMetric(
    name: string,
    value: number,
    labels?: Record<string, string>,
  ): void {
    this.metricsService.setGauge(`business_metric_${name}`, value, labels);
  }

  /**
   * Increment business counter
   */
  incrementBusinessCounter(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    this.metricsService.incrementCounter(
      `business_metric_${name}`,
      labels,
      value,
    );
  }
}
