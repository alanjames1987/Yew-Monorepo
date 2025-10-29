# Logging Setup Guide

This document describes the logging system setup and required environment variables.

## Overview

The application uses a custom logging service (`CustomLoggerService`) that sends logs to two destinations:
1. **Loki** - Self-hosted log aggregation system
2. **Datadog** - Cloud-based monitoring and analytics platform

## Environment Variables

Add these variables to your `.env` file:

```env
# Loki Configuration
LOKI_URL=http://localhost:3100

# Datadog Configuration
DATADOG_API_KEY=your_datadog_api_key_here
DATADOG_SITE=datadoghq.com

# Service Information
SERVICE_NAME=yew-backend
NODE_ENV=development
HOSTNAME=your-hostname
```

### Variable Descriptions

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `LOKI_URL` | Optional | URL to your Loki instance | `http://localhost:3100` |
| `DATADOG_API_KEY` | Optional | Your Datadog API key | `abc123...` |
| `DATADOG_SITE` | Optional | Datadog site (region) | `datadoghq.com` (US), `datadoghq.eu` (EU) |
| `SERVICE_NAME` | Optional | Name of the service for log tagging | `yew-backend` |
| `NODE_ENV` | Optional | Environment name | `development`, `staging`, `production` |
| `HOSTNAME` | Optional | Server hostname | Auto-detected if not set |

**Note**: If `LOKI_URL` is not set, logs won't be sent to Loki (but will still be logged to console and Datadog). If `DATADOG_API_KEY` is not set, logs won't be sent to Datadog (but will still be logged to console and Loki).

## Loki Setup

If you don't have Loki running locally, you can start it with Docker:

```bash
# Using Docker Compose (recommended)
docker-compose up -d loki

# Or using Docker directly
docker run -d --name=loki -p 3100:3100 grafana/loki:latest
```

### Viewing Loki Logs

1. Install and run Grafana:
```bash
docker run -d --name=grafana -p 3000:3000 grafana/grafana:latest
```

2. Access Grafana at `http://localhost:3000` (default credentials: admin/admin)

3. Add Loki as a data source:
   - Go to Configuration > Data Sources
   - Add Loki data source
   - Set URL to `http://localhost:3100`
   - Save & Test

4. View logs in Explore view using LogQL queries:
```
{service="yew-backend"}
{service="yew-backend", module="IntegrationService"}
{service="yew-backend", level="error"}
{service="yew-backend"} |= "requestId"
```

## Datadog Setup

1. Sign up for Datadog at https://www.datadoghq.com/
2. Create an API key in your Datadog account:
   - Go to Organization Settings > API Keys
   - Create a new API key
   - Copy the key to your `.env` file

3. Set the correct `DATADOG_SITE` for your region:
   - US: `datadoghq.com`
   - EU: `datadoghq.eu`
   - US3: `us3.datadoghq.com`
   - US5: `us5.datadoghq.com`

### Viewing Datadog Logs

1. Go to https://app.datadoghq.com/logs
2. Use filters to search logs:
   - Service: `yew-backend`
   - Environment: `development`, `staging`, `production`
   - Module: `IntegrationService`, `UserService`, etc.
   - Request ID: `specific-request-id`

## Log Structure

All logs include the following fields:

```json
{
  "timestamp": "2025-10-23T10:30:45.123Z",
  "level": "log|error|warn|debug",
  "message": "Starting readMany",
  "service": "yew-backend",
  "environment": "development",
  "module": "IntegrationService",
  "method": "readMany",
  "requestId": "req-123-456-789",
  "userId": "user-abc-def",
  "trace": "error stack trace (if error)"
}
```

## Testing the Logger

You can test that logging is working by:

1. Making a request to any endpoint (e.g., `GET /v1/integration`)
2. Checking console output for log messages
3. Querying Loki through Grafana
4. Checking Datadog Logs dashboard

## Troubleshooting

### Logs not appearing in Loki

- Check that `LOKI_URL` is set correctly
- Verify Loki is running: `curl http://localhost:3100/ready`
- Check console for "Failed to send log to Loki" errors

### Logs not appearing in Datadog

- Check that `DATADOG_API_KEY` is set correctly
- Verify your API key is valid in Datadog settings
- Check that `DATADOG_SITE` matches your account region
- Check console for "Failed to send log to Datadog" errors

### No logs at all

- Ensure `LoggerModule` is imported in your main `AppModule`
- Verify service is injecting `CustomLoggerService`
- Check that service methods are being called

## Performance Considerations

- Logs are sent asynchronously (fire-and-forget) to avoid blocking requests
- Failed log deliveries are silently ignored to prevent application errors
- Network timeouts won't affect request performance
- Consider log volume in production - use appropriate log levels

## Security

- Never log sensitive data (passwords, tokens, credit cards, etc.)
- Be careful with PII (Personally Identifiable Information)
- The logger automatically includes userId for authenticated requests
- Review log contents before enabling in production

## Module Integration

The `LoggerModule` is global and automatically available to all modules. To use it:

```typescript
import { CustomLoggerService } from '../../common/logger/logger.service';

@Injectable()
export class YourService {
  constructor(private readonly logger: CustomLoggerService) {}

  async yourMethod(values: YourInput) {
    const context = {
      module: 'YourService',
      method: 'yourMethod',
      requestId: values.requestId,
      userId: values.userId,
    };

    this.logger.logWithContext('Starting yourMethod', context);
    // ... your code
  }
}
```

See `module.md` for detailed logging patterns and examples.
