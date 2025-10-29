import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';

import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { trace } from '@opentelemetry/api';

import { BaseRequest } from '../../dto/requests';

/**
 * Interceptor that automatically extracts trace context from OpenTelemetry
 * and adds it to the request object for use in service methods.
 *
 * This interceptor:
 * 1. Gets the active span from OpenTelemetry context
 * 2. Extracts traceId and spanId from the span context
 * 3. Attaches them to the request object as req.traceId and req.spanId
 *
 * Services can then access these values via the request object passed
 * from controllers without needing to manually extract trace context.
 */
@Injectable()
export class TracingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<BaseRequest>();

    // Get the active span from OpenTelemetry
    const activeSpan = trace.getActiveSpan();
    const spanContext = activeSpan?.spanContext();

    // Attach trace context to request object
    if (spanContext) {
      request.traceId = spanContext.traceId;
      request.spanId = spanContext.spanId;
    }

    return next.handle().pipe(
      tap(() => {
        // Could add trace-related logging here if needed
        // For now, just pass through
      }),
    );
  }
}
