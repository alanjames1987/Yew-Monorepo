# NestJS Controller Standards

This document outlines the patterns and conventions for implementing HTTP controllers in this NestJS application.

## Overview

Controllers handle HTTP requests, validate input, call service methods, transform service errors to HTTP exceptions, and return response DTOs. Controllers should be thin - all business logic belongs in services.

## Automatic Observability

This application uses **global interceptors** to automatically handle observability without requiring manual instrumentation in every controller method:

### TracingInterceptor

**Automatically extracts trace context** from OpenTelemetry and attaches it to the request:

```typescript
// Automatically done by TracingInterceptor - no manual code needed!
req.traceId = spanContext.traceId;
req.spanId = spanContext.spanId;
```

Controllers can access trace context directly from the request object:

```typescript
@Get()
async readMany(@Req() req: BaseRequest): Promise<ResponseDTO> {
  const result = await this.service.readMany({
    requestId: req.requestId,
    userId: req.user?._id,
    traceId: req.traceId,    // Automatically available
    spanId: req.spanId,      // Automatically available
  });
  return new ResponseDTO({ result });
}
```

### MetricsInterceptor

**Automatically records HTTP metrics** for every request:

- `http_requests_total` - Counter by method, route, status
- `http_request_duration_seconds` - Histogram by method, route, status
- `http_errors_total` - Counter by method, route, error type

**No manual metrics code needed in controllers!** The interceptor:
- Measures request duration
- Extracts route patterns (e.g., `/v1/integration/:domain`)
- Records success metrics on normal completion
- Records error metrics when exceptions are thrown
- Sends metrics to both Prometheus and Datadog

### ResponseInterceptor

**Automatically enriches responses** with metadata:

```typescript
// Automatically added to all responses
{
  ...data,
  requestId: req.requestId,
  duration: calculatedDuration,
  timestamp: new Date(),
}
```

### Interceptor Order

Interceptors run in this order (configured in `main.ts`):

1. **TracingInterceptor** - Extracts trace context → attaches to request
2. **MetricsInterceptor** - Records HTTP metrics → measures duration
3. **ResponseInterceptor** - Adds metadata → enriches response

### Controller Benefits

With automatic interceptors, controllers remain **clean and focused**:

```typescript
// ❌ OLD WAY - Manual instrumentation (verbose, error-prone)
@Get(':domain')
async readOne(@Req() req: BaseRequest, @Param('domain') domain: string) {
  const startTime = Date.now();
  const activeSpan = trace.getActiveSpan();
  const spanContext = activeSpan?.spanContext();

  try {
    const result = await this.service.readOne({
      traceId: spanContext?.traceId,
      spanId: spanContext?.spanId,
      domain,
    });

    const duration = (Date.now() - startTime) / 1000;
    this.metricsService.incrementCounter('http_requests_total', {
      method: 'GET',
      route: '/v1/integration/:domain',
      status: '200',
    });
    this.metricsService.recordHistogram('http_request_duration_seconds', duration, {
      method: 'GET',
      route: '/v1/integration/:domain',
      status: '200',
    });

    return new ResponseDTO({ result });
  } catch (error) {
    const duration = (Date.now() - startTime) / 1000;
    this.metricsService.incrementCounter('http_requests_total', {
      method: 'GET',
      route: '/v1/integration/:domain',
      status: '500',
    });
    this.metricsService.recordHistogram('http_request_duration_seconds', duration, {
      method: 'GET',
      route: '/v1/integration/:domain',
      status: '500',
    });
    throw error;
  }
}

// ✅ NEW WAY - Automatic instrumentation (clean, simple)
@Get(':domain')
async readOne(@Req() req: BaseRequest, @Param('domain') domain: string) {
  try {
    const result = await this.service.readOne({
      requestId: req.requestId,
      userId: req.user?._id,
      traceId: req.traceId,    // From TracingInterceptor
      spanId: req.spanId,      // From TracingInterceptor
      domain,
    });
    return new ResponseDTO({ result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new NotFoundException(error.message);
    }
    throw error;
  }
}
// Metrics automatically recorded by MetricsInterceptor!
// Trace context automatically extracted by TracingInterceptor!
// Response automatically enriched by ResponseInterceptor!
```

### When to Use Manual Instrumentation

Controllers **never** need manual metrics or tracing code. However, **services** should still use:

- **CustomTracingService** - For creating spans around business operations
- **CustomMetricsService** - For recording business metrics (e.g., orders processed, users created)

See `service.md`, `trace.md`, and `metric.md` for service-level instrumentation patterns.

## File Structure

### File Naming
- **HTTP Controllers**: `{module-name}.controller.ts`
- **Event Handlers**: `{module-name}.handler.ts` (see `async.md` for RabbitMQ patterns)

### Class Naming
- **HTTP Controllers**: `{PascalCase}Controller` (e.g., `IntegrationController`, `UserController`)
- **Event Handlers**: `{PascalCase}Handler` (e.g., `IntegrationHandler`, `UserHandler`)

## Controller Structure

### Basic Template

```typescript
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Req,
  Query,
  Param,
  Body,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiQuery, ApiBody, ApiTags } from '@nestjs/swagger';

import { Response } from 'express';

import { BaseRequest } from '../../dto/requests';

import { ModuleNameService } from './module-name.service';

import {
  ServiceError1,
  ServiceError2,
} from './module-name.error';

import { ModuleNameReadManyQueryDTO } from './dto/request.dto';

import {
  ModuleNameReadManyResponseDTO,
  ModuleNameReadOneResponseDTO,
} from './dto/response.dto';

@ApiTags('Module Name')
@Controller({
  version: '1',
  path: 'module-name',
})
export class ModuleNameController {
  constructor(private readonly moduleNameService: ModuleNameService) {}

  @Get()
  @ApiQuery({ type: ModuleNameReadManyQueryDTO })
  @ApiOkResponse({ type: ModuleNameReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: ModuleNameReadManyQueryDTO,
  ): Promise<ModuleNameReadManyResponseDTO> {
    const { total, results } = await this.moduleNameService.readMany({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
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
  @ApiParam({
    name: 'id',
    type: String,
    description: 'Description of the parameter',
    example: 'example-value',
  })
  @ApiOkResponse({ type: ModuleNameReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<ModuleNameReadOneResponseDTO> {
    try {
      const result = await this.moduleNameService.readOne({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        id,
      });

      return new ModuleNameReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof ServiceError1) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof ServiceError2) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
```

## Core Patterns

### Decorators

#### Class-Level Decorators
```typescript
@ApiTags('Module Name')  // Groups endpoints in Swagger UI
@Controller({
  version: '1',          // API versioning (required)
  path: 'module-name',   // Base path for all routes
})
```

#### Method-Level Decorators
```typescript
@Get()                         // HTTP method decorator
@ApiQuery({ type: DTOClass })  // Documents query parameters
@ApiParam({ name, type, ... }) // Documents path parameters
@ApiBody({ type: DTOClass })   // Documents request body
@ApiOkResponse({ type: DTOClass }) // Documents success response
```

### Parameters

#### Extracting Request Data
```typescript
@Req() req: BaseRequest      // Full request object (includes user, requestId)
@Query() query: QueryDTO     // Query string parameters (?key=value)
@Param('id') id: string      // Path parameters (/resource/:id)
@Body() body: BodyDTO        // Request body (POST, PUT, PATCH)
@Res() res: Response         // Raw response object (for binary responses)
```

### Dependency Injection

```typescript
constructor(
  private readonly moduleNameService: ModuleNameService,
  @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
) {}
```

**Patterns**:
- Use `private readonly` for all injected dependencies
- Service injection is always required
- RabbitMQ client injection is optional (only if emitting events)

## HTTP Methods

### Standard CRUD Operations

#### GET - List Resources (readMany)
```typescript
@Get()
@ApiQuery({ type: ModuleNameReadManyQueryDTO })
@ApiOkResponse({ type: ModuleNameReadManyResponseDTO })
async readMany(
  @Req() req: BaseRequest,
  @Query() query: ModuleNameReadManyQueryDTO,
): Promise<ModuleNameReadManyResponseDTO> {
  const { total, results } = await this.moduleNameService.readMany({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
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
```

**Key Points**:
- Pass `query` object to response DTO (helps frontend with pagination)
- Extract `total` and `results` from service response
- Always include `requestId` and `userId` for logging
- No try-catch needed if service doesn't throw custom errors

#### GET - Single Resource (readOne)
```typescript
@Get(':id')
@ApiParam({
  name: 'id',
  type: String,
  description: 'The unique identifier',
  example: '123',
})
@ApiOkResponse({ type: ModuleNameReadOneResponseDTO })
async readOne(
  @Req() req: BaseRequest,
  @Param('id') id: string,
): Promise<ModuleNameReadOneResponseDTO> {
  try {
    const result = await this.moduleNameService.readOne({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
      id,
    });

    return new ModuleNameReadOneResponseDTO({ result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new NotFoundException(error.message);
    }
    throw error;
  }
}
```

#### POST - Create Resource (createOne)
```typescript
@Post()
@ApiBody({ type: ModuleNameCreateOneBodyDTO })
@ApiOkResponse({ type: ModuleNameCreateOneResponseDTO })
async createOne(
  @Req() req: BaseRequest,
  @Body() body: ModuleNameCreateOneBodyDTO,
): Promise<ModuleNameCreateOneResponseDTO> {
  try {
    const result = await this.moduleNameService.createOne({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
      name: body.name,
      // ... other body fields
    });

    return new ModuleNameCreateOneResponseDTO({ result });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
```

#### PUT/PATCH - Update Resource (updateOne)
```typescript
@Put(':id')
@ApiParam({ name: 'id', type: String })
@ApiBody({ type: ModuleNameUpdateOneBodyDTO })
@ApiOkResponse({ type: ModuleNameUpdateOneResponseDTO })
async updateOne(
  @Req() req: BaseRequest,
  @Param('id') id: string,
  @Body() body: ModuleNameUpdateOneBodyDTO,
): Promise<ModuleNameUpdateOneResponseDTO> {
  try {
    const result = await this.moduleNameService.updateOne({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
      id,
      ...body,
    });

    return new ModuleNameUpdateOneResponseDTO({ result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof ValidationError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
```

#### DELETE - Remove Resource (deleteOne)
```typescript
@Delete(':id')
@ApiParam({ name: 'id', type: String })
@ApiOkResponse({ type: ModuleNameDeleteOneResponseDTO })
async deleteOne(
  @Req() req: BaseRequest,
  @Param('id') id: string,
): Promise<ModuleNameDeleteOneResponseDTO> {
  try {
    const result = await this.moduleNameService.deleteOne({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
      id,
    });

    return new ModuleNameDeleteOneResponseDTO({ result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new NotFoundException(error.message);
    }
    throw error;
  }
}
```

## Error Handling

### Pattern

```typescript
try {
  const result = await this.service.method();
  return new ResponseDTO({ result });
} catch (error) {
  if (error instanceof CustomError1) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof CustomError2) {
    throw new BadRequestException(error.message);
  }
  throw error;
}
```

### HTTP Exception Mapping

| Service Error Type | HTTP Exception | Status Code |
|-------------------|----------------|-------------|
| `NotFoundError` | `NotFoundException` | 404 |
| `ValidationError` | `BadRequestException` | 400 |
| `UnauthorizedError` | `UnauthorizedException` | 401 |
| `ForbiddenError` | `ForbiddenException` | 403 |
| `ConflictError` | `ConflictException` | 409 |
| Other errors | Re-throw as-is | 500 |

**Patterns**:
- Import custom errors from `module-name.error.ts` (NOT from service file)
- Use `instanceof` checks for specific error types
- Always re-throw unknown errors (`throw error`)
- Translate service errors to HTTP exceptions
- Use the error's message property directly

## Special Response Types

### Binary Responses (Images, Files)

```typescript
@Get(':id/icon.png')
@ApiOkResponse({
  description: 'PNG icon for the resource',
  content: {
    'image/png': {
      schema: {
        type: 'string',
        format: 'binary',
      },
    },
  },
})
async readIcon(
  @Req() req: BaseRequest,
  @Param('id') id: string,
  @Res() res: Response,
): Promise<void> {
  const buffer = await this.moduleNameService.getIcon({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
    id,
  });

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(buffer);
}
```

**Patterns**:
- Use `@Res() res: Response` to access raw response
- Return type is `Promise<void>`
- Set appropriate `Content-Type` header
- Consider cache headers for static resources
- Use `res.send()` for buffer data

## Swagger Documentation

### Complete Example

```typescript
@Get(':id')
@ApiParam({
  name: 'id',
  type: String,
  description: 'The unique identifier of the resource',
  example: 'abc-123-def',
})
@ApiOkResponse({
  type: ModuleNameReadOneResponseDTO,
  description: 'Successfully retrieved the resource',
})
async readOne(
  @Req() req: BaseRequest,
  @Param('id') id: string,
): Promise<ModuleNameReadOneResponseDTO> {
  // Implementation
}
```

**Required for All Endpoints**:
- `@ApiTags()` on controller class
- `@ApiOkResponse()` with type for every endpoint
- `@ApiQuery()` for query parameters
- `@ApiParam()` for path parameters with example
- `@ApiBody()` for request body
- Description strings for clarity

## Request Context

### BaseRequest Properties

```typescript
interface BaseRequest {
  user?: {
    _id: string;
    email: string;
    // ... other user properties
  };
  requestId: string;  // Unique identifier for this request
}
```

### Passing Context to Services

```typescript
await this.moduleNameService.someMethod({
  user: req.user,           // User object (for authorization)
  requestId: req.requestId, // Request ID (for logging/tracing)
  userId: req.user?._id,    // User ID (for logging)
  // ... other parameters
});
```

**Always Include**:
- `user` - Full user object for authorization checks
- `requestId` - Unique request identifier for tracing
- `userId` - User ID for logging (if authenticated)

## Event Emission (Async Patterns)

### Emitting Events After Operations

```typescript
@Post()
async createOne(
  @Req() req: BaseRequest,
  @Body() body: CreateBodyDTO,
): Promise<CreateResponseDTO> {
  const result = await this.moduleNameService.createOne({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
    ...body,
  });

  // Emit event after successful creation
  this.rabbitMQClient.emit('moduleName.created', {
    id: result.id,
    name: result.name,
    timestamp: new Date(),
  });

  return new CreateResponseDTO({ result });
}
```

**Patterns**:
- Emit events AFTER successful service operation
- Don't await event emission (fire-and-forget)
- Include timestamp and relevant data
- Use dot notation for event names: `moduleName.eventName`
- See `async.md` for complete RabbitMQ patterns

## Import Organization

Organize imports in this order:

```typescript
// 1. NestJS core modules
import {
  Controller,
  Get,
  Post,
  // ...
} from '@nestjs/common';

// 2. Swagger decorators
import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

// 3. Third-party libraries
import { Response } from 'express';

// 4. Base/shared DTOs and types
import { BaseRequest } from '../../dto/requests';

// 5. Local service imports
import { ModuleNameService } from './module-name.service';

// 6. Local error imports
import {
  ServiceError1,
  ServiceError2,
} from './module-name.error';

// 7. Local DTO imports
import { ModuleNameQueryDTO } from './dto/request.dto';
import { ModuleNameResponseDTO } from './dto/response.dto';
```

Add blank lines between import groups.

## Best Practices

### Do
- ✅ Always use API versioning: `version: '1'`
- ✅ Inject `BaseRequest` for user context and requestId
- ✅ Return instantiated DTO classes, not plain objects
- ✅ Pass structured objects to service methods
- ✅ Import errors from error file, not service file
- ✅ Use try-catch blocks for operations that may throw custom errors
- ✅ Always include `requestId` and `userId` when calling services
- ✅ Use async/await for asynchronous operations
- ✅ Document all endpoints with Swagger decorators
- ✅ For `readMany`, pass `query` to response DTO

### Don't
- ❌ Don't put business logic in controllers
- ❌ Don't return plain objects (always use DTO classes)
- ❌ Don't throw HTTP exceptions from services (use custom errors)
- ❌ Don't use individual parameters (use structured objects)
- ❌ Don't skip Swagger documentation
- ❌ Don't forget to set `this.operation` in response DTOs
- ❌ Don't mix HTTP endpoints with event handlers (see `async.md`)
- ❌ Don't forget error handling for operations that can fail

## Method Naming Conventions

Standard service method names:
- `readMany()` - List/filtering/sorting operations
- `readOne()` - Get single entity
- `createOne()` - Create new entity
- `updateOne()` - Update existing entity
- `deleteOne()` - Delete entity

Controller methods should match service method names.

## Controller vs Handler

| Aspect | Controller | Handler |
|--------|-----------|---------|
| **Purpose** | HTTP endpoints | RabbitMQ event listeners |
| **File** | `module-name.controller.ts` | `module-name.handler.ts` |
| **Decorator** | `@Controller({ version, path })` | `@Controller()` |
| **Methods** | `@Get()`, `@Post()`, etc. | `@EventPattern('event.name')` |
| **Returns** | Response DTOs | `void` (ack/nack message) |
| **Can emit events** | ✅ Yes | ✅ Yes |
| **Can listen to events** | ❌ No | ✅ Yes |

See `async.md` for complete handler patterns.

## Related Documentation

- **Service patterns**: See `service.md`
- **DTO patterns**: See `dto.md`
- **Error patterns**: See `error.md`
- **Logging patterns**: See `log.md`
- **Async/RabbitMQ patterns**: See `async.md`
- **Entity patterns**: See `entity.md`
