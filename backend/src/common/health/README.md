# HealthService

Component health monitoring service that checks database and filesystem health and records the results as Prometheus metrics.

## Usage

Health checks are performed automatically every 30 seconds and metrics are exported.

### Endpoints

- `GET /health` - Detailed health information: status, uptime, memory, and
  per-component checks (database, filesystem) from the 30s interval.
  Unauthenticated.
- `GET /health/status` - Full application status: live/ready, live Postgres
  and OpenSearch checks, registered integrations, and argon2 hashes of
  configured secrets (never the raw values). Requires authorization.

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
  }
}
```

Health metrics are exported to Prometheus through `CustomMetricsService`, at `GET /metrics`.
