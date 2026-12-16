# CustomTracingService

OpenTelemetry distributed tracing service. When `TRACING_ENABLED=true`, `src/main.ts` starts the OpenTelemetry SDK with an OTLP exporter that sends traces to `${TEMPO_URL}/v1/traces` (Tempo). When tracing is off, the service's methods do nothing.

## Usage

```typescript
@Injectable()
export class ExampleService {
  constructor(private readonly tracingService: CustomTracingService) {}

  async doSomething(id: string) {
    return await this.tracingService.traceAsync(
      'ExampleService.doSomething',
      async (span) => {
        // Add attributes to the span
        span.setAttributes({
          'service.name': 'ExampleService',
          'service.method': 'doSomething',
          'resource.id': id,
        });

        // Your business logic
        const result = await this.performWork(id);

        return result;
      },
    );
  }
}
```

Traces are automatically linked across services using W3C Trace Context headers.
