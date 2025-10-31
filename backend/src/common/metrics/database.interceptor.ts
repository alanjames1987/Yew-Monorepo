import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { CustomMetricsService } from './metrics.service';

/**
 * Interceptor for database operations to automatically track query metrics
 *
 * This is a decorator/interceptor pattern that can be applied to repository methods
 * or TypeORM query builders to track database performance.
 *
 * Usage:
 *
 * @Injectable()
 * export class UserRepository {
 *   constructor(private readonly metricsService: CustomMetricsService) {}
 *
 *   async findOne(id: string) {
 *     return await this.trackQuery('SELECT', 'users', async () => {
 *       return await this.repository.findOne({ where: { id } });
 *     });
 *   }
 *
 *   async trackQuery<T>(
 *     operation: string,
 *     table: string,
 *     fn: () => Promise<T>
 *   ): Promise<T> {
 *     const startTime = Date.now();
 *
 *     try {
 *       const result = await fn();
 *       const duration = (Date.now() - startTime) / 1000;
 *
 *       this.metricsService.incrementCounter('database_queries_total', {
 *         operation,
 *         table,
 *         status: 'success',
 *       });
 *
 *       this.metricsService.recordHistogram('database_query_duration_seconds', duration, {
 *         operation,
 *         table,
 *         status: 'success',
 *       });
 *
 *       // Track slow queries (over 1 second)
 *       if (duration > 1.0) {
 *         this.metricsService.incrementCounter('database_slow_queries_total', {
 *           operation,
 *           table,
 *         });
 *       }
 *
 *       return result;
 *     } catch (error) {
 *       const duration = (Date.now() - startTime) / 1000;
 *
 *       this.metricsService.incrementCounter('database_queries_total', {
 *         operation,
 *         table,
 *         status: 'error',
 *       });
 *
 *       this.metricsService.recordHistogram('database_query_duration_seconds', duration, {
 *         operation,
 *         table,
 *         status: 'error',
 *       });
 *
 *       this.metricsService.incrementCounter('database_query_errors_total', {
 *         operation,
 *         table,
 *         error_type: error.constructor.name,
 *       });
 *
 *       throw error;
 *     }
 *   }
 * }
 */

// /**
//  * Helper function to track database queries
//  * Can be used in any repository or service
//  */
// export async function trackDatabaseQuery<T>(
//   metricsService: CustomMetricsService,
//   operation: string,
//   table: string,
//   fn: () => Promise<T>,
// ): Promise<T> {
//   const startTime = Date.now();

//   try {
//     const result = await fn();
//     const duration = (Date.now() - startTime) / 1000;

//     metricsService.incrementCounter('database_queries_total', {
//       operation,
//       table,
//       status: 'success',
//     });

//     metricsService.recordHistogram('database_query_duration_seconds', duration, {
//       operation,
//       table,
//       status: 'success',
//     });

//     // Track slow queries (over 1 second)
//     if (duration > 1.0) {
//       metricsService.incrementCounter('database_slow_queries_total', {
//         operation,
//         table,
//       });
//     }

//     return result;
//   } catch (error) {
//     const duration = (Date.now() - startTime) / 1000;

//     metricsService.incrementCounter('database_queries_total', {
//       operation,
//       table,
//       status: 'error',
//     });

//     metricsService.recordHistogram('database_query_duration_seconds', duration, {
//       operation,
//       table,
//       status: 'error',
//     });

//     metricsService.incrementCounter('database_query_errors_total', {
//       operation,
//       table,
//       error_type: error.constructor.name,
//     });

//     throw error;
//   }
// }

// /**
//  * Helper function to track cache operations
//  */
// export async function trackCacheOperation<T>(
//   metricsService: CustomMetricsService,
//   operation: 'get' | 'set' | 'delete',
//   cacheName: string,
//   fn: () => Promise<T>,
// ): Promise<T> {
//   const startTime = Date.now();

//   try {
//     const result = await fn();
//     const duration = (Date.now() - startTime) / 1000;

//     // For GET operations, track hit/miss
//     if (operation === 'get') {
//       const isHit = result !== null && result !== undefined;
//       metricsService.incrementCounter('cache_operations_total', {
//         operation,
//         result: isHit ? 'hit' : 'miss',
//         cache: cacheName,
//       });
//     } else {
//       metricsService.incrementCounter('cache_operations_total', {
//         operation,
//         result: 'success',
//         cache: cacheName,
//       });
//     }

//     metricsService.recordHistogram('cache_operation_duration_seconds', duration, {
//       operation,
//       cache: cacheName,
//     });

//     return result;
//   } catch (error) {
//     const duration = (Date.now() - startTime) / 1000;

//     metricsService.incrementCounter('cache_operations_total', {
//       operation,
//       result: 'error',
//       cache: cacheName,
//     });

//     metricsService.recordHistogram('cache_operation_duration_seconds', duration, {
//       operation,
//       cache: cacheName,
//     });

//     throw error;
//   }
// }

// /**
//  * Helper function to track external API calls
//  */
// export async function trackExternalAPICall<T>(
//   metricsService: CustomMetricsService,
//   service: string,
//   endpoint: string,
//   fn: () => Promise<T>,
// ): Promise<T> {
//   const startTime = Date.now();

//   try {
//     const result = await fn();
//     const duration = (Date.now() - startTime) / 1000;

//     metricsService.incrementCounter('external_api_calls_total', {
//       service,
//       endpoint,
//       status: 'success',
//     });

//     metricsService.recordHistogram('external_api_call_duration_seconds', duration, {
//       service,
//       endpoint,
//       status: 'success',
//     });

//     return result;
//   } catch (error) {
//     const duration = (Date.now() - startTime) / 1000;

//     // Extract status code if available
//     const statusCode = error.response?.status?.toString() || 'unknown';

//     metricsService.incrementCounter('external_api_calls_total', {
//       service,
//       endpoint,
//       status: 'error',
//     });

//     metricsService.recordHistogram('external_api_call_duration_seconds', duration, {
//       service,
//       endpoint,
//       status: 'error',
//     });

//     metricsService.incrementCounter('external_api_errors_total', {
//       service,
//       endpoint,
//       error_type: error.constructor.name,
//       status_code: statusCode,
//     });

//     throw error;
//   }
// }
