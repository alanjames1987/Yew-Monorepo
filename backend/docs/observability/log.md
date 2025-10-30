# NestJS Logging Standards

This document outlines the patterns and conventions for implementing logging in this NestJS application.

## Overview

This application uses `CustomLoggerService` which outputs logs to:
1. **Loki** - Self-hosted log aggregation system
2. **Datadog** - Cloud-based monitoring and analytics platform

Logging provides observability into application behavior, errors, and performance. All logs include structured context for tracing requests across services.

## File Structure

### File Naming
- **Log files**: `{module-name}.log.ts`

### Content
Each log file defines log codes for the module:

```typescript
export const LOG_CODES = {
  // Define log codes here if needed
} as const;
```

Currently, log codes are optional. The primary logging mechanism uses the `CustomLoggerService` with structured context.

## Logger Setup

### Service Integration

Import and inject the logger in your service:

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';

@Injectable()
export class ModuleNameService {
  constructor(
    private readonly logger: CustomLoggerService,
    // ... other dependencies
  ) {}

  async methodName(values: Input): Promise<Output> {
    // Use logger methods here
  }
}
```

**Patterns**:
- Logger is always the first constructor dependency
- Use `private readonly` modifier
- Import from `../../common/logger/logger.service`

## Service Input Interfaces

All service input interfaces must include `requestId` and `userId` for tracing:

```typescript
export interface ModuleNameReadManyInput {
  user?: any;           // User object for authorization
  requestId?: string;   // Unique identifier for this request (from req.requestId)
  userId?: string;      // User ID for logging (from req.user?._id)
  filter?: ModuleNameFilter;
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: string;
}

export interface ModuleNameReadOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  id: string;
}

export interface ModuleNameCreateOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  name: string;
  description?: string;
}
```

**Required Fields**:
- `user?: any` - User context for authorization
- `requestId?: string` - Request ID for tracing across services
- `userId?: string` - User ID for logging and filtering

## Controller Patterns

Extract `requestId` and `userId` from the request and pass to service:

```typescript
@Get()
async readMany(
  @Req() req: BaseRequest,
  @Query() query: ModuleNameReadManyQueryDTO,
): Promise<ModuleNameReadManyResponseDTO> {
  const { total, results } = await this.moduleNameService.readMany({
    user: req.user,
    requestId: req.requestId,        // Pass requestId
    userId: req.user?._id,           // Pass userId (if authenticated)
    filter: query.filter,
    skip: query.skip,
    limit: query.limit,
    sortKey: query.sortKey,
    sortValue: query.sortValue,
  });

  return new ModuleNameReadManyResponseDTO({
    query,
    total,
    results,
  });
}

@Get(':id')
async readOne(
  @Req() req: BaseRequest,
  @Param('id') id: string,
): Promise<ModuleNameReadOneResponseDTO> {
  const result = await this.moduleNameService.readOne({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
    id,
  });

  return new ModuleNameReadOneResponseDTO({ result });
}
```

**Key Points**:
- Always extract and pass `req.requestId`
- Always extract and pass `req.user?._id` as `userId`
- Use optional chaining for `userId` (user may not be authenticated)

## Service Logging Patterns

### Standard Logging Pattern

Every service method should follow this pattern:

```typescript
async methodName(
  values: ModuleNameMethodInput,
): Promise<ModuleNameMethodOutput> {
  // 1. Create logging context
  const context = {
    module: 'ModuleNameService',
    method: 'methodName',
    requestId: values.requestId,
    userId: values.userId,
    // Add method-specific fields
    id: values.id,
    domain: values.domain,
  };

  // 2. Log method start
  this.logger.logWithContext('Starting methodName', context);

  try {
    // 3. Business logic here
    const result = await this.performOperation();

    // 4. Log method completion with result summary
    this.logger.logWithContext('Completed methodName', {
      ...context,
      resultCount: result.length,
      status: result.status,
    });

    return result;
  } catch (error) {
    // 5. Log errors with stack trace
    this.logger.errorWithContext(
      'Error in methodName',
      error instanceof Error ? error.stack || '' : String(error),
      {
        ...context,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    throw error;
  }
}
```

### Logging Context Structure

Every log should include a context object:

```typescript
const context = {
  module: 'ModuleNameService',     // Service class name
  method: 'methodName',             // Method being executed
  requestId: values.requestId,      // Unique request identifier
  userId: values.userId,            // User ID (if authenticated)
  // Add method-specific fields below
  id: values.id,                    // Resource ID
  domain: values.domain,            // Domain being processed
  total: result.total,              // Result count
};
```

**Required Fields**:
- `module` - Service class name (e.g., `'IntegrationService'`, `'UserService'`)
- `method` - Method name (e.g., `'readMany'`, `'createOne'`)
- `requestId` - From input values
- `userId` - From input values

**Optional Fields** (add as needed):
- Resource identifiers (`id`, `domain`, `email`)
- Result summaries (`total`, `count`, `status`)
- Operation details (`step`, `phase`, `action`)

## Logging Methods

The `CustomLoggerService` provides these methods:

### logWithContext(message, context)

Log informational messages with context:

```typescript
this.logger.logWithContext('User created successfully', {
  module: 'UserService',
  method: 'createOne',
  requestId: values.requestId,
  userId: values.userId,
  newUserId: result.id,
});
```

**Use for**:
- Method start
- Method completion
- Important state changes
- Successful operations

### errorWithContext(message, trace, context)

Log errors with stack trace and context:

```typescript
this.logger.errorWithContext(
  'Failed to create user',
  error instanceof Error ? error.stack || '' : String(error),
  {
    module: 'UserService',
    method: 'createOne',
    requestId: values.requestId,
    userId: values.userId,
    error: error instanceof Error ? error.message : String(error),
  },
);
```

**Use for**:
- Errors and exceptions
- Failed operations
- Unexpected conditions

**Parameters**:
- `message` - Error description
- `trace` - Stack trace (pass `error.stack || ''`)
- `context` - Context object (include error message in context)

### warnWithContext(message, context)

Log warnings with context:

```typescript
this.logger.warnWithContext('Deprecated API called', {
  module: 'UserService',
  method: 'legacyMethod',
  requestId: values.requestId,
  userId: values.userId,
});
```

**Use for**:
- Deprecated features
- Non-critical issues
- Potential problems
- Resource limits approaching

### debugWithContext(message, context)

Log debug information (development only):

```typescript
this.logger.debugWithContext('Processing step 3', {
  module: 'UserService',
  method: 'complexOperation',
  requestId: values.requestId,
  userId: values.userId,
  step: 3,
  data: intermediateResult,
});
```

**Use for**:
- Development debugging
- Detailed operation traces
- Internal state inspection

## Complete Examples

### readMany Method

```typescript
async readMany(
  values: IntegrationReadManyInput,
): Promise<IntegrationReadManyOutput> {
  const context = {
    module: 'IntegrationService',
    method: 'readMany',
    requestId: values.requestId,
    userId: values.userId,
  };

  this.logger.logWithContext('Starting readMany', context);

  try {
    // Build query
    const where = {};
    if (values.filter?.q) {
      where.name = { $regex: values.filter.q, $options: 'i' };
    }

    // Execute query
    const [entities, total] = await this.repository.findAndCount({
      where,
      skip: values.skip || 0,
      take: values.limit || 10,
    });

    const results = entities.map(entity => this.toIntegration(entity));

    this.logger.logWithContext('Completed readMany', {
      ...context,
      total,
    });

    return { total, results };
  } catch (error) {
    this.logger.errorWithContext(
      'Error in readMany',
      error instanceof Error ? error.stack || '' : String(error),
      {
        ...context,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    throw error;
  }
}
```

### readOne Method

```typescript
async readOne(
  values: IntegrationReadOneInput,
): Promise<Integration> {
  const context = {
    module: 'IntegrationService',
    method: 'readOne',
    requestId: values.requestId,
    userId: values.userId,
    domain: values.domain,
  };

  this.logger.logWithContext('Starting readOne', context);

  try {
    const entity = await this.repository.findOne({
      where: { domain: values.domain },
    });

    if (!entity) {
      // Log specific error before throwing
      this.logger.errorWithContext(
        `Integration not found: ${values.domain}`,
        '',
        context,
      );
      throw new IntegrationNotFoundError(values.domain);
    }

    this.logger.logWithContext('Completed readOne', {
      ...context,
      name: entity.name,
    });

    return this.toIntegration(entity);
  } catch (error) {
    // Only log if not already logged (avoid duplicate logging)
    if (!(error instanceof IntegrationNotFoundError)) {
      this.logger.errorWithContext(
        'Error in readOne',
        error instanceof Error ? error.stack || '' : String(error),
        {
          ...context,
          error: error instanceof Error ? error.message : String(error),
        },
      );
    }
    throw error;
  }
}
```

### createOne Method

```typescript
async createOne(
  values: IntegrationCreateOneInput,
): Promise<Integration> {
  const context = {
    module: 'IntegrationService',
    method: 'createOne',
    requestId: values.requestId,
    userId: values.userId,
    domain: values.domain,
  };

  this.logger.logWithContext('Starting createOne', context);

  try {
    // Validation
    if (!values.domain || values.domain.trim() === '') {
      this.logger.errorWithContext(
        'Validation failed: domain is required',
        '',
        context,
      );
      throw new IntegrationValidationError(
        values.domain || '',
        'domain',
        'Domain cannot be empty',
      );
    }

    // Check for duplicates
    const existing = await this.repository.findOne({
      where: { domain: values.domain },
    });

    if (existing) {
      this.logger.errorWithContext(
        `Integration already exists: ${values.domain}`,
        '',
        context,
      );
      throw new IntegrationAlreadyExistsError(values.domain);
    }

    // Create entity
    const entity = this.repository.create({
      domain: values.domain,
      name: values.name,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await this.repository.save(entity);

    this.logger.logWithContext('Completed createOne', {
      ...context,
      id: entity.id,
    });

    return this.toIntegration(entity);
  } catch (error) {
    // Don't log errors we've already logged
    if (
      !(error instanceof IntegrationValidationError) &&
      !(error instanceof IntegrationAlreadyExistsError)
    ) {
      this.logger.errorWithContext(
        'Error in createOne',
        error instanceof Error ? error.stack || '' : String(error),
        {
          ...context,
          error: error instanceof Error ? error.message : String(error),
        },
      );
    }
    throw error;
  }
}
```

## Avoiding Duplicate Logging

Don't log the same error multiple times. Use this pattern:

```typescript
try {
  if (!entity) {
    // Log specific error
    this.logger.errorWithContext(
      `Resource not found: ${values.id}`,
      '',
      context,
    );
    throw new ResourceNotFoundError(values.id);
  }

  return this.toResource(entity);
} catch (error) {
  // Only log if not already logged
  if (!(error instanceof ResourceNotFoundError)) {
    this.logger.errorWithContext(
      'Error in readOne',
      error instanceof Error ? error.stack || '' : String(error),
      {
        ...context,
        error: error instanceof Error ? error.message : String(error),
      },
    );
  }
  throw error;
}
```

**Pattern**:
1. Log specific errors before throwing custom error classes
2. In catch block, check if error is an instance of your custom error
3. Only log if it's NOT your custom error (to avoid duplicates)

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

## Environment Setup

### Required Environment Variables

Add these to your `.env` file:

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

### Variable Details

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `LOKI_URL` | Optional | URL to Loki instance | `http://localhost:3100` |
| `DATADOG_API_KEY` | Optional | Datadog API key | `abc123...` |
| `DATADOG_SITE` | Optional | Datadog site (region) | `datadoghq.com` (US), `datadoghq.eu` (EU) |
| `SERVICE_NAME` | Optional | Service name for tagging | `yew-backend` |
| `NODE_ENV` | Optional | Environment name | `development`, `staging`, `production` |
| `HOSTNAME` | Optional | Server hostname | Auto-detected if not set |

**Note**: If `LOKI_URL` is not set, logs won't be sent to Loki (but will still log to console and Datadog). If `DATADOG_API_KEY` is not set, logs won't be sent to Datadog (but will still log to console and Loki).

## Viewing Logs

### Loki (via Grafana)

1. Access Grafana at `http://localhost:3000`
2. Use LogQL queries to search:

```
{service="yew-backend"}
{service="yew-backend", module="IntegrationService"}
{service="yew-backend", level="error"}
{service="yew-backend"} |= "requestId"
{service="yew-backend", requestId="req-123-456"}
```

### Datadog

1. Go to https://app.datadoghq.com/logs
2. Use filters to search:
   - Service: `yew-backend`
   - Environment: `development`, `staging`, `production`
   - Module: `IntegrationService`, `UserService`, etc.
   - Request ID: `specific-request-id`

## Logging Best Practices

### Do
- ✅ Always log method start and completion
- ✅ Include `requestId` and `userId` in all logs
- ✅ Log errors with stack traces
- ✅ Add relevant context (IDs, counts, status)
- ✅ Avoid duplicate logging (don't log same error twice)
- ✅ Use appropriate log levels (`log`, `error`, `warn`, `debug`)
- ✅ Keep messages concise (use context for details)
- ✅ Log important business events and state changes
- ✅ Include result summaries in completion logs
- ✅ Log before throwing custom errors
- ✅ Pass `error.stack || ''` for stack traces

### Don't
- ❌ Don't log the same error multiple times
- ❌ Don't log sensitive data (passwords, tokens, credit cards)
- ❌ Don't use console.log (use logger methods)
- ❌ Don't skip requestId or userId
- ❌ Don't log without context
- ❌ Don't forget to log method start and completion
- ❌ Don't block on logging (logger is async)
- ❌ Don't log every single action (log important events)

## Log Principles

### Consistent Structure

Every log should have:
- Module/service/class name
- Method name
- User ID (if available)
- Request ID (unique to each request)

### Request Tracing

Each request gets a unique `requestId`:
- Generated at the request entry point
- Passed through all service calls
- Passed to external services (ML servers, APIs)
- Allows tracing a single request through the entire system

### User Tracking

The `userId` should be:
- Extracted from authenticated user (`req.user._id`)
- Passed to all service methods
- Passed to external services
- Used for filtering and analysis

### Actionable Logging

Log every important action a service performs, not just the beginning and end:

```typescript
async processOrder(values: ProcessOrderInput): Promise<Order> {
  const context = {
    module: 'OrderService',
    method: 'processOrder',
    requestId: values.requestId,
    userId: values.userId,
    orderId: values.orderId,
  };

  this.logger.logWithContext('Starting processOrder', context);

  // Log each important step
  this.logger.logWithContext('Validating order', context);
  const validation = await this.validateOrder(values.orderId);

  this.logger.logWithContext('Checking inventory', context);
  const inventory = await this.checkInventory(values.items);

  this.logger.logWithContext('Processing payment', context);
  const payment = await this.processPayment(values.paymentMethod);

  this.logger.logWithContext('Creating shipment', context);
  const shipment = await this.createShipment(values.address);

  this.logger.logWithContext('Completed processOrder', {
    ...context,
    paymentId: payment.id,
    shipmentId: shipment.id,
  });

  return order;
}
```

## Integration with External Services

When calling external services (ML servers, APIs), pass `requestId` and `userId`:

```typescript
async callMLServer(values: CallMLInput): Promise<MLResult> {
  const response = await fetch('https://ml-server.example.com/predict', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': values.requestId,      // Pass requestId
      'X-User-ID': values.userId,            // Pass userId
    },
    body: JSON.stringify({
      data: values.data,
    }),
  });

  return response.json();
}
```

This allows tracing requests across multiple services.

## Performance Considerations

- Logs are sent asynchronously (fire-and-forget) to avoid blocking requests
- Failed log deliveries are silently ignored to prevent application errors
- Network timeouts won't affect request performance
- Consider log volume in production - use appropriate log levels

## Security

- Never log sensitive data (passwords, tokens, credit cards, SSNs)
- Be careful with PII (Personally Identifiable Information)
- The logger automatically includes `userId` for authenticated requests
- Review log contents before enabling in production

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

## Related Documentation

- **Setup guide**: See `backend/LOGGING_SETUP.md`
- **Service patterns**: See `service.md`
- **Controller patterns**: See `controller.md`
- **Error patterns**: See `error.md`
