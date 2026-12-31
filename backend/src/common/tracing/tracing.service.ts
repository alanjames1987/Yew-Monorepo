import { Injectable, OnModuleInit } from '@nestjs/common';
import { trace, context, Span, SpanStatusCode } from '@opentelemetry/api';

import { TRACING_ENABLED } from '../config/secrets';

@Injectable()
export class CustomTracingService implements OnModuleInit {
  private readonly tracer;

  constructor() {
    this.tracer = trace.getTracer('canknowpy-backend');
  }

  onModuleInit() {}

  /**
   * Start a new span
   * @param name - Span name (e.g., 'IntegrationService.createOne')
   * @param attributes - Span attributes/tags
   * @returns Active span
   */
  startSpan(name: string, attributes?: Record<string, any>): Span {
    if (!TRACING_ENABLED) {
      return trace.getTracer('noop').startSpan('noop');
    }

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
    if (!TRACING_ENABLED) {
      const noopSpan = trace.getTracer('noop').startSpan('noop');
      return await fn(noopSpan);
    }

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
    if (!TRACING_ENABLED) {
      return undefined;
    }

    return trace.getActiveSpan();
  }

  /**
   * Add attributes to the current active span
   */
  setAttributes(attributes: Record<string, any>): void {
    if (!TRACING_ENABLED) {
      return;
    }

    const span = this.getActiveSpan();
    if (span) {
      span.setAttributes(attributes);
    }
  }

  /**
   * Add an event to the current active span
   */
  addEvent(name: string, attributes?: Record<string, any>): void {
    if (!TRACING_ENABLED) {
      return;
    }

    const span = this.getActiveSpan();
    if (span) {
      span.addEvent(name, attributes);
    }
  }

  /**
   * Record an exception on the current active span
   */
  recordException(error: Error): void {
    if (!TRACING_ENABLED) {
      return;
    }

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
