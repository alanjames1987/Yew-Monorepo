import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';

import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';

import { CustomMetricsService } from './metrics.service';
import { METRICS_ENABLED } from '../config/secrets';

/**
 * Interceptor that automatically records HTTP metrics for all requests
 *
 * Metrics recorded:
 * - http_requests_total (counter) - Total HTTP requests by method, route, status
 * - http_request_duration_seconds (histogram) - Request duration by method, route, status
 * - http_errors_total (counter) - Total HTTP errors by method, route, error type
 *
 * This interceptor runs after the controller handler completes but before
 * the response is sent to the client.
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metricsService: CustomMetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (!METRICS_ENABLED) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const startTime = Date.now();

    // Get route information
    const method = request.method;
    const route = this.getRoute(context);

    return next.handle().pipe(
      tap(() => {
        // Success case - record metrics
        const duration = (Date.now() - startTime) / 1000;
        const statusCode = response.statusCode.toString();

        this.metricsService.incrementCounter('http_requests_total', {
          method,
          route,
          status: statusCode,
        });

        this.metricsService.recordHistogram(
          'http_request_duration_seconds',
          duration,
          {
            method,
            route,
            status: statusCode,
          },
        );
      }),
      catchError((error) => {
        // Error case - record error metrics
        const duration = (Date.now() - startTime) / 1000;
        const statusCode = this.getStatusCodeFromError(error);

        this.metricsService.incrementCounter('http_requests_total', {
          method,
          route,
          status: statusCode,
        });

        this.metricsService.recordHistogram(
          'http_request_duration_seconds',
          duration,
          {
            method,
            route,
            status: statusCode,
          },
        );

        this.metricsService.incrementCounter('http_errors_total', {
          method,
          route,
          error_type: error.constructor.name,
        });

        // Re-throw the error so it continues through the exception filter chain
        return throwError(() => error);
      }),
    );
  }

  /**
   * Extract the route pattern from the execution context
   * Returns the parameterized route (e.g., /v1/integration/:domain)
   */
  private getRoute(context: ExecutionContext): string {
    const request = context.switchToHttp().getRequest();

    // Try to get the route from the handler metadata
    const handler = context.getHandler();
    const controller = context.getClass();

    // Get the controller path prefix
    const controllerPath = Reflect.getMetadata('path', controller) || '';
    const controllerVersion = Reflect.getMetadata('version', controller) || '';

    // Get the handler path
    const handlerPath = Reflect.getMetadata('path', handler) || '';

    // Construct the full route
    let route = '';

    if (controllerVersion) {
      route += `/v${controllerVersion}`;
    }

    if (controllerPath) {
      route += `/${controllerPath}`;
    }

    if (handlerPath) {
      route += `/${handlerPath}`;
    }

    // Clean up double slashes
    route = route.replace(/\/+/g, '/');

    // Fallback to request route if metadata not available
    if (!route || route === '/') {
      route = request.route?.path || request.url;
    }

    return route || 'unknown';
  }

  /**
   * Extract HTTP status code from error object
   */
  private getStatusCodeFromError(error: any): string {
    // NestJS HTTP exceptions have a status property
    if (error.status) {
      return error.status.toString();
    }

    // Check for getStatus method (some exception types)
    if (typeof error.getStatus === 'function') {
      return error.getStatus().toString();
    }

    // Default to 500 for unknown errors
    return '500';
  }
}
