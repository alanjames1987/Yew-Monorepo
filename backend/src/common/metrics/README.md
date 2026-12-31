# CustomMetricsService

Prometheus metrics service built on `prom-client`, supporting counters, gauges, histograms and summaries.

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
    this.metricsService.recordHistogram('operation_duration_seconds', duration, {
      operation: 'example',
    });

    // Set a gauge (current value)
    this.metricsService.setGauge('active_connections', 42);
  }
}
```

Metrics, plus default Node process metrics prefixed `canknowpy_backend_`, are exposed at `GET /metrics` for Prometheus to scrape. Per-request HTTP metrics are recorded only when `METRICS_ENABLED=true`.
