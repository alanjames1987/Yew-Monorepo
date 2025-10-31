import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { BaseRequest } from '../dto/requests';
import { ContextService, RequestContext } from './context.service';

/**
 * ContextInterceptor extracts request context and stores it in AsyncLocalStorage
 *
 * This interceptor MUST be registered FIRST in the interceptor chain to ensure
 * the context is available for all subsequent interceptors and request handlers.
 *
 * It extracts the following from the request:
 * - requestId (from RequestIdMiddleware)
 * - userId (from AuthGuard)
 * - traceId (from TracingInterceptor)
 * - spanId (from TracingInterceptor)
 * - timestamp (request start time)
 *
 * The context is then available throughout the request lifecycle via ContextService.
 *
 * @example
 * // In main.ts
 * app.useGlobalInterceptors(
 *   app.get(ContextInterceptor),  // MUST BE FIRST
 *   app.get(TracingInterceptor),
 *   app.get(MetricsInterceptor),
 *   new ResponseInterceptor(),
 * );
 */
@Injectable()
export class ContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<BaseRequest>();

    // Build request context from request object
    const requestContext: RequestContext = {
      requestId: request.requestId,
      userId: request.user?.id,
      traceId: request.traceId,
      spanId: request.spanId,
      timestamp: request.start || new Date(),
    };

    // Run the rest of the request handler within this AsyncLocalStorage context
    // This ensures all downstream code can access the context via ContextService
    return new Observable((subscriber) => {
      ContextService.run(requestContext, () => {
        next.handle().subscribe(subscriber);
      });
    });
  }
}
