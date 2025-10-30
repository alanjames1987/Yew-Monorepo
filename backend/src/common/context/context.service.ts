import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

/**
 * Request context interface containing correlation IDs and user information
 */
export interface RequestContext {
  requestId: string;
  userId?: string;
  traceId?: string;
  spanId?: string;
  timestamp: Date;
}

/**
 * ContextService provides request-scoped context using AsyncLocalStorage
 *
 * This service eliminates the need to pass requestId, userId, traceId, and spanId
 * through every service method call. Instead, the context is stored in AsyncLocalStorage
 * by ContextInterceptor and can be retrieved anywhere in the request chain.
 *
 * @example
 * // In a service
 * constructor(private readonly contextService: ContextService) {}
 *
 * async someMethod() {
 *   const requestId = this.contextService.getRequestId();
 *   const context = this.contextService.getLoggingContext();
 *   this.logger.logWithContext('Doing work', context);
 * }
 */
@Injectable()
export class ContextService {
  private static asyncLocalStorage = new AsyncLocalStorage<RequestContext>();

  /**
   * Store context and run callback within that context
   * This is called by ContextInterceptor to initialize the context
   *
   * @internal
   */
  static run<T>(context: RequestContext, callback: () => T): T {
    return this.asyncLocalStorage.run(context, callback);
  }

  /**
   * Get the entire request context
   * Returns undefined if called outside of a request context
   */
  getContext(): RequestContext | undefined {
    return ContextService.asyncLocalStorage.getStore();
  }

  /**
   * Get the request ID
   * Returns undefined if called outside of a request context
   */
  getRequestId(): string | undefined {
    return this.getContext()?.requestId;
  }

  /**
   * Get the user ID
   * Returns undefined if no user is authenticated or called outside of a request context
   */
  getUserId(): string | undefined {
    return this.getContext()?.userId;
  }

  /**
   * Get the trace ID from OpenTelemetry
   * Returns undefined if tracing is not enabled or called outside of a request context
   */
  getTraceId(): string | undefined {
    return this.getContext()?.traceId;
  }

  /**
   * Get the span ID from OpenTelemetry
   * Returns undefined if tracing is not enabled or called outside of a request context
   */
  getSpanId(): string | undefined {
    return this.getContext()?.spanId;
  }

  /**
   * Get the request timestamp
   * Returns undefined if called outside of a request context
   */
  getTimestamp(): Date | undefined {
    return this.getContext()?.timestamp;
  }

  /**
   * Get all context fields suitable for logging
   * This is a convenience method for including context in log statements
   *
   * @example
   * const context = {
   *   module: 'MyService',
   *   method: 'myMethod',
   *   ...this.contextService.getLoggingContext(),
   * };
   * this.logger.logWithContext('Starting work', context);
   */
  getLoggingContext(): Partial<RequestContext> {
    const ctx = this.getContext();
    if (!ctx) {
      return {};
    }

    return {
      requestId: ctx.requestId,
      userId: ctx.userId,
      traceId: ctx.traceId,
      spanId: ctx.spanId,
    };
  }

  /**
   * Check if we are currently within a request context
   * Useful for conditional logic or debugging
   */
  hasContext(): boolean {
    return this.getContext() !== undefined;
  }

  /**
   * Get a context value with a fallback
   *
   * @example
   * const requestId = this.contextService.getRequestIdOr('unknown');
   */
  getRequestIdOr(fallback: string): string {
    return this.getRequestId() ?? fallback;
  }

  getUserIdOr(fallback: string): string {
    return this.getUserId() ?? fallback;
  }

  getTraceIdOr(fallback: string): string {
    return this.getTraceId() ?? fallback;
  }

  getSpanIdOr(fallback: string): string {
    return this.getSpanId() ?? fallback;
  }
}
