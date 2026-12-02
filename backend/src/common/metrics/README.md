# CustomMetricsService

Prometheus and Datadog metrics service supporting counters, gauges, and histograms.

## Usage

```typescript
@Injectable()
export class ExampleService {
  constructor(private readonly metricsService: CustomMetricsService) {}

  async doSomething() {
    // Increment a counter
    this.metricsService.incrementCounter('operations_total', {
      operation: 'example',
      status: 'success',
    });

    // Record a histogram (duration, size, etc.)
    const duration = 0.123;
    this.metricsService.recordHistogram(
      'operation_duration_seconds',
      duration,
      {
        operation: 'example',
      },
    );

    // Set a gauge (current value)
    this.metricsService.setGauge('active_connections', 42);
  }
}
```

Metrics are automatically exposed at `/metrics` for Prometheus and sent to Datadog via DogStatsD.
