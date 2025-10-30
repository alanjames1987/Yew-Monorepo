# HealthService

Component health monitoring service that checks database, cache, RabbitMQ, and filesystem health.

## Usage

Health checks are performed automatically every 30 seconds and metrics are exported.

### Endpoints

- `GET /health` - Detailed health information
- `GET /health/ready` - Readiness probe (for Kubernetes)
- `GET /health/live` - Liveness probe (for Kubernetes)

### Track Custom Stats

```typescript
@Injectable()
export class DatabaseService {
  constructor(private readonly healthService: HealthService) {}

  async getPoolStats() {
    // Track database connection pool stats
    this.healthService.trackDatabasePoolStats({
      active: 5,
      idle: 10,
      waiting: 0,
      max: 20,
    });

    // Track queue depth
    this.healthService.trackQueueStats('example_queue', {
      depth: 100,
      consumers: 2,
      ready: 80,
      unacked: 20,
    });
  }
}
```

Health metrics are automatically exported to Prometheus and Datadog.
