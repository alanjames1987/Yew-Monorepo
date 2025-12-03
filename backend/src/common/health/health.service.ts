// import { Injectable, OnModuleInit } from '@nestjs/common';
// import { CustomMetricsService } from '../metrics/metrics.service';
// import { CustomLoggerService } from '../logger/logger.service';

// export interface HealthCheckResult {
//   healthy: boolean;
//   latency?: number;
//   error?: string;
// }

// export interface ComponentHealth {
//   component: string;
//   healthy: boolean;
//   latency?: number;
//   error?: string;
//   timestamp: Date;
// }

// /**
//  * Health check service that monitors various application components
//  * and exports health metrics to Prometheus/Datadog
//  */
// @Injectable()
// export class HealthService implements OnModuleInit {
//   private healthCheckInterval: NodeJS.Timeout;

//   constructor(
//     private readonly metricsService: CustomMetricsService,
//     private readonly logger: CustomLoggerService,
//   ) {}

//   onModuleInit() {
//     // Start periodic health checks every 30 seconds
//     this.healthCheckInterval = setInterval(() => {
//       this.performHealthChecks().catch((error) => {
//         this.logger.errorWithContext(
//           'Error performing health checks',
//           error instanceof Error ? error.stack || '' : String(error),
//           {
//             module: 'HealthService',
//             method: 'performHealthChecks',
//             error: error instanceof Error ? error.message : String(error),
//           },
//         );
//       });
//     }, 30000);

//     // Perform initial health check
//     this.performHealthChecks();

//     // Record application startup
//     this.metricsService.setGauge('application_uptime_seconds', 0);
//     this.metricsService.setGauge('application_version_info', 1, {
//       version: process.env.APP_VERSION || '1.0.0',
//       environment: process.env.NODE_ENV || 'development',
//     });
//   }

//   onModuleDestroy() {
//     if (this.healthCheckInterval) {
//       clearInterval(this.healthCheckInterval);
//     }
//   }

//   /**
//    * Perform health checks on all components
//    */
//   async performHealthChecks(): Promise<ComponentHealth[]> {
//     const checks: Promise<ComponentHealth>[] = [
//       this.checkDatabase(),
//       this.checkCache(),
//       this.checkRabbitMQ(),
//       this.checkFileSystem(),
//     ];

//     const results = await Promise.allSettled(checks);

//     const healthResults: ComponentHealth[] = results.map((result, index) => {
//       if (result.status === 'fulfilled') {
//         return result.value;
//       } else {
//         const componentNames = ['database', 'cache', 'rabbitmq', 'filesystem'];
//         return {
//           component: componentNames[index],
//           healthy: false,
//           error: result.reason?.message || 'Unknown error',
//           timestamp: new Date(),
//         };
//       }
//     });

//     // Record health metrics
//     healthResults.forEach((health) => {
//       this.metricsService.setGauge(
//         'application_health_status',
//         health.healthy ? 1 : 0,
//         {
//           component: health.component,
//         },
//       );

//       if (health.latency) {
//         this.metricsService.recordHistogram(
//           'health_check_duration_seconds',
//           health.latency,
//           {
//             component: health.component,
//           },
//         );
//       }
//     });

//     // Record overall health
//     const allHealthy = healthResults.every((h) => h.healthy);
//     this.metricsService.setGauge(
//       'application_health_status',
//       allHealthy ? 1 : 0,
//       {
//         component: 'overall',
//       },
//     );

//     // Update uptime
//     this.metricsService.setGauge(
//       'application_uptime_seconds',
//       process.uptime(),
//     );

//     return healthResults;
//   }

//   /**
//    * Check database health
//    */
//   async checkDatabase(): Promise<ComponentHealth> {
//     const startTime = Date.now();

//     try {
//       // TODO: Implement actual database health check
//       // Example: await this.dataSource.query('SELECT 1');

//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'database',
//         healthy: true,
//         latency,
//         timestamp: new Date(),
//       };
//     } catch (error) {
//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'database',
//         healthy: false,
//         latency,
//         error: error instanceof Error ? error.message : String(error),
//         timestamp: new Date(),
//       };
//     }
//   }

//   /**
//    * Check cache (Redis) health
//    */
//   async checkCache(): Promise<ComponentHealth> {
//     const startTime = Date.now();

//     try {
//       // TODO: Implement actual cache health check
//       // Example: await this.redis.ping();

//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'cache',
//         healthy: true,
//         latency,
//         timestamp: new Date(),
//       };
//     } catch (error) {
//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'cache',
//         healthy: false,
//         latency,
//         error: error instanceof Error ? error.message : String(error),
//         timestamp: new Date(),
//       };
//     }
//   }

//   /**
//    * Check RabbitMQ health
//    */
//   async checkRabbitMQ(): Promise<ComponentHealth> {
//     const startTime = Date.now();

//     try {
//       // TODO: Implement actual RabbitMQ health check
//       // Example: Check connection status

//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'rabbitmq',
//         healthy: true,
//         latency,
//         timestamp: new Date(),
//       };
//     } catch (error) {
//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'rabbitmq',
//         healthy: false,
//         latency,
//         error: error instanceof Error ? error.message : String(error),
//         timestamp: new Date(),
//       };
//     }
//   }

//   /**
//    * Check file system health
//    */
//   async checkFileSystem(): Promise<ComponentHealth> {
//     const startTime = Date.now();

//     try {
//       const fs = require('fs').promises;
//       const path = require('path');

//       // Check if integration directory is readable
//       const integrationPath = path.join(__dirname, '../../integration');
//       await fs.access(integrationPath, fs.constants.R_OK);

//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'filesystem',
//         healthy: true,
//         latency,
//         timestamp: new Date(),
//       };
//     } catch (error) {
//       const latency = (Date.now() - startTime) / 1000;

//       return {
//         component: 'filesystem',
//         healthy: false,
//         latency,
//         error: error instanceof Error ? error.message : String(error),
//         timestamp: new Date(),
//       };
//     }
//   }

//   /**
//    * Track database connection pool stats
//    * Call this periodically or when pool stats change
//    */
//   trackDatabasePoolStats(stats: {
//     active: number;
//     idle: number;
//     waiting: number;
//     max: number;
//   }): void {
//     this.metricsService.setGauge('database_connections_active', stats.active, {
//       database: 'postgresql',
//     });

//     this.metricsService.setGauge('database_connections_idle', stats.idle, {
//       database: 'postgresql',
//     });

//     this.metricsService.setGauge(
//       'database_connections_waiting',
//       stats.waiting,
//       {
//         database: 'postgresql',
//       },
//     );

//     this.metricsService.setGauge('database_connections_max', stats.max, {
//       database: 'postgresql',
//     });

//     // Calculate utilization percentage
//     const utilization = stats.active / stats.max;
//     this.metricsService.setGauge(
//       'database_connection_pool_utilization',
//       utilization,
//       {
//         database: 'postgresql',
//       },
//     );
//   }

//   /**
//    * Track cache stats
//    * Call this periodically to monitor cache health
//    */
//   trackCacheStats(stats: {
//     size: number;
//     hits: number;
//     misses: number;
//     evictions: number;
//   }): void {
//     this.metricsService.setGauge('cache_size_bytes', stats.size, {
//       cache: 'redis',
//     });

//     // Calculate hit ratio
//     const total = stats.hits + stats.misses;
//     if (total > 0) {
//       const hitRatio = stats.hits / total;
//       this.metricsService.setGauge('cache_hit_ratio', hitRatio, {
//         cache: 'redis',
//       });
//     }

//     this.metricsService.setGauge('cache_evictions_total', stats.evictions, {
//       cache: 'redis',
//     });
//   }

//   /**
//    * Track RabbitMQ queue stats
//    * Call this periodically to monitor queue health
//    */
//   trackQueueStats(
//     queue: string,
//     stats: {
//       depth: number;
//       consumers: number;
//       ready: number;
//       unacked: number;
//     },
//   ): void {
//     this.metricsService.setGauge('rabbitmq_queue_depth', stats.depth, {
//       queue,
//     });

//     this.metricsService.setGauge('rabbitmq_queue_consumers', stats.consumers, {
//       queue,
//     });

//     this.metricsService.setGauge('rabbitmq_queue_messages_ready', stats.ready, {
//       queue,
//     });

//     this.metricsService.setGauge(
//       'rabbitmq_queue_messages_unacked',
//       stats.unacked,
//       {
//         queue,
//       },
//     );
//   }

//   /**
//    * Track business metrics
//    */
//   trackBusinessMetric(
//     name: string,
//     value: number,
//     labels?: Record<string, string>,
//   ): void {
//     this.metricsService.setGauge(`business_metric_${name}`, value, labels);
//   }

//   /**
//    * Increment business counter
//    */
//   incrementBusinessCounter(
//     name: string,
//     labels?: Record<string, string>,
//     value: number = 1,
//   ): void {
//     this.metricsService.incrementCounter(
//       `business_metric_${name}`,
//       labels,
//       value,
//     );
//   }
// }
