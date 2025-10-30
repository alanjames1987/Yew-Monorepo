# CustomTracingService

OpenTelemetry distributed tracing service that sends traces to both Tempo and Datadog APM.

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
