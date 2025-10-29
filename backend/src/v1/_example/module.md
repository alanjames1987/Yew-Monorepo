# NestJS Module Standards and Patterns

This document outlines the coding standards, patterns, and conventions used in this NestJS application, as observed from the `integration` module.

## Module Structure

### File Organization

Each module follows a consistent file structure:

```
module-name/
├── dto/
│   ├── request.dto.ts
│   └── response.dto.ts
├── entities/                    (optional - if using database)
│   └── module-name.entity.ts
├── README.md                    (optional)
├── module-name.controller.ts
├── module-name.service.ts
├── module-name.module.ts
├── module-name.error.ts
└── module-name.log.ts
```

### Naming Conventions

#### File Names
- **Module files**: `{module-name}.module.ts`
- **Controller files**: `{module-name}.controller.ts`
- **Service files**: `{module-name}.service.ts`
- **Error files**: `{module-name}.error.ts`
- **Log files**: `{module-name}.log.ts`
- **DTOs**: `request.dto.ts`, `response.dto.ts`
- **Entities**: `{module-name}.entity.ts`

All file names use kebab-case (lowercase with hyphens).

#### Class Names
- **Modules**: `{PascalCase}Module` (e.g., `IntegrationModule`)
- **Controllers**: `{PascalCase}Controller` (e.g., `IntegrationController`)
- **Services**: `{PascalCase}Service` (e.g., `IntegrationService`)
- **DTOs**: `{PascalCase}{Operation}{Type}DTO` (e.g., `IntegrationReadManyQueryDTO`, `IntegrationReadManyResponseDTO`)
- **Result Classes**: `{PascalCase}Result` (e.g., `IntegrationResult`)
- **Error Classes**: `{PascalCase}{Description}Error` (e.g., `IntegrationNotFoundError`)

#### Identifiers and Operations
- **Domain identifiers**: Use `snake_case` (e.g., `gmail`, `google_drive`)
- **Operation names**: Use dot notation with camelCase segments (e.g., `integration.readMany`, `integration.readOne`)
- **Error names**: Use dot notation with camelCase segments (e.g., `integration.notFoundError`, `integration.manifestParseError`)

## Module File (`*.module.ts`)

### Structure

```typescript
import { Module, forwardRef } from '@nestjs/common';

// modules

import { DependencyModule } from '../dependency/dependency.module';

// controllers

import { ModuleNameController } from './module-name.controller';

// services

import { ModuleNameService } from './module-name.service';

@Module({
  imports: [
    forwardRef(() => DependencyModule),
  ],
  controllers: [ModuleNameController],
  providers: [ModuleNameService],
})
export class ModuleNameModule {}
```

### Patterns

- Use section comments to organize imports: `// modules`, `// controllers`, `// services`
- Use `forwardRef()` for circular dependencies
- Keep module definition clean and minimal

## Controller File (`*.controller.ts`)

### Structure

```typescript
import {
  Controller,
  Get,
  Post,
  // ... other decorators
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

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
      // Implementation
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

### Patterns

- Always use API versioning: `version: '1'`
- Use `@ApiTags()` for Swagger documentation
- Use `@ApiOkResponse()`, `@ApiQuery()`, `@ApiParam()` for all endpoints
- Inject `BaseRequest` for accessing user context and other request data: `@Req() req: BaseRequest`
- Use try-catch blocks to translate service errors to HTTP exceptions
- Import service errors from the error file (`module-name.error.ts`), not from the service file
- Return instantiated DTO classes, not plain objects
- Pass request parameters and query as structured objects to service methods
- Use async/await for asynchronous operations
- **For `readMany` endpoints**: Pass the `query` object to the response DTO along with `total` and `results`

### Error Handling Pattern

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

### Special Response Types

For binary responses (images, files):
```typescript
@Get(':id/icon.png')
@ApiOkResponse({
  description: 'Resource description',
  content: {
    'image/png': {
      schema: {
        type: 'string',
        format: 'binary',
      },
    },
  },
})
async readResource(
  @Req() req: BaseRequest,
  @Param('id') id: string,
  @Res() res: Response,
): Promise<void> {
  const buffer = await this.service.getResource({ id });

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(buffer);
}
```

## Service File (`*.service.ts`)

### Structure

```typescript
import { Injectable } from '@nestjs/common';

import {
  CustomError1,
  CustomError2,
} from './module-name.error';

// Domain Types

export interface ModuleName {
  id: string;
  name: string;
  // ... other fields
}

export interface ModuleNameFilter {
  q?: string;
  // ... other filter fields
}

export interface ModuleNameReadManyInput {
  user?: any;
  filter?: ModuleNameFilter;
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: string;
}

export interface ModuleNameReadManyOutput {
  total: number;
  results: ModuleName[];
}

export interface ModuleNameReadOneInput {
  user?: any;
  id: string;
}

// Service

@Injectable()
export class ModuleNameService {
  constructor() {}

  /**
   * Convert Entity to domain object
   * @param entity - The entity from database
   * @returns Plain object matching domain interface
   */
  private toModuleName(entity: ModuleNameEntity): ModuleName {
    return {
      id: entity.id,
      name: entity.name,
      // ... other fields
    };
  }

  /**
   * Method description
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of domain objects
   */
  async readMany(
    values: ModuleNameReadManyInput,
  ): Promise<ModuleNameReadManyOutput> {
    // Fetch entities from database
    const entities = await this.repository.find();
    const results = entities.map(entity => this.toModuleName(entity));

    return {
      total: results.length,
      results,
    };
  }

  /**
   * Method description
   * @param values - Input containing the identifier
   * @returns The domain object
   * @throws {CustomError1} When condition occurs
   * @throws {CustomError2} When another condition occurs
   */
  async readOne(values: ModuleNameReadOneInput): Promise<ModuleName> {
    const entity = await this.repository.findOne({ where: { id: values.id } });

    if (!entity) {
      throw new CustomError1(values.id);
    }

    return this.toModuleName(entity);
  }
}
```

### Patterns

- Use `@Injectable()` decorator
- Define TypeScript interfaces for all inputs and outputs
- Define domain interfaces (e.g., `User`, `Integration`) that represent the shape of data returned by the service
- Domain interfaces should NOT be the entity class - they should be plain TypeScript interfaces specific to the service layer
- Create a private helper method (e.g., `toUser()`, `toIntegration()`) to convert entity instances to domain objects
- Group interfaces by operation (Input/Output pairs)
- Import custom error classes from the error file (`module-name.error.ts`)
- Use JSDoc comments with `@param`, `@returns`, and `@throws` tags
- All method parameters use structured objects (not individual parameters)
- Include `user?: any` in input interfaces for authorization context
- Include pagination fields (`skip`, `limit`, `sortKey`, `sortValue`) in readMany inputs
- Return structured objects with `{ total, results }` pattern for list operations
- Return domain interfaces (not entity instances) - services should return plain objects that match the domain interface
- All service methods should convert entity instances to domain objects before returning
- Throw custom error classes, not generic errors

### Method Naming

- `readMany()` - List/filtering/sorting operations
- `readOne()` - Get single entity
- `createOne()` - Create new entity
- `updateOne()` - Update existing entity
- `deleteOne()` - Delete entity

## Error File (`*.error.ts`)

### Structure

```typescript
export const ERROR_CODES = {
  DESCRIPTIVE_NAME: 'moduleName.descriptiveName',
} as const;

export class CustomError1 extends Error {
  constructor(public paramName: string) {
    super(`Error message with '${paramName}'`);
    this.name = 'moduleName.error1';
  }
}

export class CustomError2 extends Error {
  constructor(
    public param1: string,
    public originalError: Error,
  ) {
    super(
      `Error message with '${param1}': ${originalError.message}`,
    );
    this.name = 'moduleName.error2';
  }
}
```

### Patterns

- Define `ERROR_CODES` constant object with `as const` assertion
- Error codes use dot notation: `moduleName.errorType`
- Custom error classes extend `Error`
- Store relevant context as public properties in constructor
- Set `this.name` property using dot notation with camelCase segments
- Include context variables in error messages
- For wrapped errors, include original error and reference its message

## Log File (`*.log.ts`)

### Structure

```typescript
export const LOG_CODES = {
} as const;
```

### Patterns

- Define `LOG_CODES` constant object with `as const` assertion
- Log codes follow same naming pattern as error codes

## DTO Files

### Request DTO (`dto/request.dto.ts`)

```typescript
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';
import { FilterQuery } from 'mongoose';

import { BaseReadManyQueryDTO } from '../../../dto/requests';

export class ModuleNameReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Field description',
    example: 'example-value',
  })
  @IsOptional()
  @IsString()
  public q?: string;

  public get filter(): any {
    const filter: FilterQuery<any> = super.filter;

    if (this.q) {
      filter.q = this.q;
    }

    return filter;
  }
}
```

### Patterns

- Extend base DTO classes: `BaseReadManyQueryDTO`, `BaseReadOneQueryDTO`, etc.
- Use `@ApiPropertyOptional()` for optional fields
- Use class-validator decorators: `@IsString()`, `@IsOptional()`, etc.
- Implement constructor that calls `super()` and uses `Object.assign()`
- Use `public` modifier for all properties
- Implement `filter` getter to build database query objects
- Chain validation decorators (optional decorator last)

### Response DTO (`dto/response.dto.ts`)

```typescript
import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../dto/responses';

export class ModuleNameResult {
  @ApiProperty({
    type: String,
    example: 'example-value',
    description: 'Field description',
  })
  public field1: string;

  @ApiProperty({
    type: String,
    example: 'Another example',
  })
  public field2: string;
}

export class ModuleNameReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameReadManyQueryDTO,
    description: 'The query parameters used for this request',
  })
  public query: ModuleNameReadManyQueryDTO;

  @ApiProperty({
    type: Number,
    description: 'Total count of results',
  })
  public total: number;

  @ApiProperty({
    type: [ModuleNameResult],
    description: 'List of results',
  })
  public results: ModuleNameResult[];
}

export class ModuleNameReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameResult,
    description: 'Result details',
  })
  public result: ModuleNameResult;
}
```

### Patterns

- Create separate `Result` class for the domain entity shape
- Extend base response DTOs: `BaseReadManyResponseDTO`, `BaseReadOneResponseDTO`
- Set `this.operation` in constructor with dot notation: `moduleName.operation`
- Use `@ApiProperty()` (not optional) for all result fields
- Specify `type` explicitly in decorator (even for primitives)
- Provide `example` and `description` for better API documentation
- Use array type notation: `type: [ClassName]` for arrays
- Use `public` modifier for all properties
- Constructor pattern: `super()`, set operation, `Object.assign()`
- **For `ReadManyResponseDTO`**: Include `query`, `total`, and `results` properties
- The `query` property should contain the query parameters used for the request (helps with pagination/filtering on frontend)

## TypeScript Patterns

### Interfaces

- Define domain interfaces in service files
- Use `export interface` (not classes) for data shapes
- Suffix with purpose: `Input`, `Output`, `Filter`
- Include optional `user` field for authorization

### Types

- Use explicit types, avoid `any` except for user context
- Prefer interfaces over type aliases for object shapes
- Use `const` assertions for constant objects: `as const`

### Access Modifiers

- Use `public` for DTO properties
- Use `private readonly` for injected dependencies
- Use `public` for error class constructor parameters (creates properties)

### Async/Await

- All service methods are `async`
- All controller methods are `async`
- Use `Promise<Type>` return types explicitly

## Documentation Standards

### JSDoc Comments

- Document all public service methods
- Use `@param` for parameters (with description)
- Use `@returns` for return values
- Use `@throws` for error conditions
- Keep descriptions concise but meaningful

### Swagger/OpenAPI

- Use `@ApiTags()` on controllers
- Use `@ApiOkResponse()` on all endpoints
- Use `@ApiQuery()` for query parameters
- Use `@ApiParam()` for path parameters
- Provide examples for all documented fields
- Include descriptions for clarity

### Comments

- Use section comments in imports: `// modules`, `// controllers`, `// services`
- Use TODO comments for planned improvements: `// TODO: description`
- Add inline comments for non-obvious logic
- Keep comments up-to-date with code

## Import Organization

Organize imports in this order:
1. NestJS core modules (`@nestjs/common`, `@nestjs/swagger`)
2. Third-party libraries (`express`, `mongoose`)
3. Base/shared DTOs and types
4. Local service imports
5. Local error imports (from `module-name.error.ts`)
6. Local DTO imports

Add blank lines between import groups.

Use section comments to separate import types in module files.

## General Principles

1. **Consistency**: Follow established patterns throughout the codebase
2. **Type Safety**: Use TypeScript interfaces and explicit types
3. **Validation**: Use class-validator decorators on DTOs
4. **Documentation**: Document with both JSDoc and Swagger decorators
5. **Error Handling**: Use custom error classes, translate to HTTP exceptions in controllers
6. **Separation of Concerns**: Keep business logic in services, HTTP concerns in controllers
7. **Structured Parameters**: Pass objects, not individual parameters
8. **Explicit Returns**: Always instantiate response DTOs, include operation name
9. **User Context**: Include user in service inputs for authorization
10. **Versioning**: Use API versioning on controllers

## Anti-Patterns to Avoid

1. Don't return plain objects from controllers (always use DTO classes)
2. Don't throw HTTP exceptions from services (use custom errors)
3. Don't use individual parameters (use structured input objects)
4. Don't skip Swagger documentation
5. Don't mix business logic into controllers
6. Don't use `any` type
7. Don't forget to call `super()` in DTO constructors
8. Don't forget to set `this.operation` in response DTOs

## Logging

### Overview

All modules use the `CustomLoggerService` which outputs logs to both a self-hosted Loki server and Datadog. Logging provides observability into application behavior, errors, and performance.

### Logger Setup

Import and inject the logger in your service:

```typescript
import { CustomLoggerService } from '../../common/logger/logger.service';

@Injectable()
export class ModuleNameService {
  constructor(private readonly logger: CustomLoggerService) {}
}
```

### Service Interface Patterns

All service input interfaces must include `requestId` and `userId` for tracing:

```typescript
export interface ModuleNameReadManyInput {
  user?: any;
  requestId?: string;  // From req.requestId
  userId?: string;      // From req.user?._id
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
```

### Controller Patterns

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
```

### Service Logging Patterns

Log at the start and end of every service method, and log all errors:

```typescript
async readMany(
  values: ModuleNameReadManyInput,
): Promise<ModuleNameReadManyOutput> {
  // Create logging context
  const context = {
    module: 'ModuleNameService',
    method: 'readMany',
    requestId: values.requestId,
    userId: values.userId,
  };

  // Log method start
  this.logger.logWithContext('Starting readMany', context);

  try {
    // Business logic here
    const result = {
      total: 10,
      results: [],
    };

    // Log method completion with result summary
    this.logger.logWithContext('Completed readMany', {
      ...context,
      total: result.total,
    });

    return result;
  } catch (error) {
    // Log errors with stack trace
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

### Logging Methods

The `CustomLoggerService` provides these methods:

#### `logWithContext(message, context)`
Log informational messages with context:
```typescript
this.logger.logWithContext('User created successfully', {
  module: 'UserService',
  method: 'createOne',
  requestId: values.requestId,
  userId: values.userId,
});
```

#### `errorWithContext(message, trace, context)`
Log errors with stack trace and context:
```typescript
this.logger.errorWithContext(
  'Failed to create user',
  error.stack || '',
  {
    module: 'UserService',
    method: 'createOne',
    requestId: values.requestId,
    userId: values.userId,
    error: error.message,
  },
);
```

#### `warnWithContext(message, context)`
Log warnings with context:
```typescript
this.logger.warnWithContext('Deprecated API called', {
  module: 'UserService',
  method: 'legacyMethod',
  requestId: values.requestId,
});
```

#### `debugWithContext(message, context)`
Log debug information (development only):
```typescript
this.logger.debugWithContext('Processing step 3', {
  module: 'UserService',
  method: 'complexOperation',
  requestId: values.requestId,
  step: 3,
});
```

### Log Context Structure

Every log should include:

```typescript
const context = {
  module: 'ModuleNameService',     // Service class name
  method: 'methodName',             // Method being executed
  requestId: values.requestId,      // Unique request identifier
  userId: values.userId,            // User ID (if authenticated)
  // Add method-specific fields
  domain: values.domain,            // Example: domain being processed
  total: result.total,              // Example: result count
};
```

### Error Logging Pattern

Don't log the same error multiple times:

```typescript
async readOne(values: ModuleNameReadOneInput): Promise<ModuleName> {
  const context = {
    module: 'ModuleNameService',
    method: 'readOne',
    requestId: values.requestId,
    userId: values.userId,
    id: values.id,
  };

  this.logger.logWithContext('Starting readOne', context);

  try {
    // Check if resource exists
    if (!exists) {
      // Log specific error
      this.logger.errorWithContext(
        `Resource not found: ${values.id}`,
        '',
        context,
      );
      throw new ModuleNameNotFoundError(values.id);
    }

    // Business logic...

    this.logger.logWithContext('Completed readOne', context);
    return result;
  } catch (error) {
    // Only log if not already logged (don't double-log known errors)
    if (!(error instanceof ModuleNameNotFoundError)) {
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

### Environment Variables

Required environment variables for logging:

```env
# Loki Configuration
LOKI_URL=http://localhost:3100

# Datadog Configuration
DATADOG_API_KEY=your_datadog_api_key
DATADOG_SITE=datadoghq.com

# Service Information
SERVICE_NAME=yew-backend
NODE_ENV=development
```

### Logging Best Practices

1. **Always log method start and completion** - Helps track execution flow
2. **Include requestId and userId** - Essential for tracing requests across services
3. **Log errors with stack traces** - Use `errorWithContext()` with stack trace
4. **Add relevant context** - Include IDs, counts, and other useful metadata
5. **Avoid duplicate logging** - Don't log the same error multiple times
6. **Use appropriate log levels** - `log` for normal, `error` for errors, `warn` for warnings, `debug` for development
7. **Keep messages concise** - Use the message for action, context for details
8. **Log asynchronously** - Logger automatically sends to Loki/Datadog without blocking

### Example: Complete Service with Logging

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { UserNotFoundError } from './user.error';

export interface UserReadOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  id: string;
}

@Injectable()
export class UserService {
  constructor(private readonly logger: CustomLoggerService) {}

  async readOne(values: UserReadOneInput): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'readOne',
      requestId: values.requestId,
      userId: values.userId,
      targetUserId: values.id,
    };

    this.logger.logWithContext('Starting readOne', context);

    try {
      const user = await this.userRepository.findOne({
        where: { id: values.id },
      });

      if (!user) {
        this.logger.errorWithContext(
          `User not found: ${values.id}`,
          '',
          context,
        );
        throw new UserNotFoundError(values.id);
      }

      this.logger.logWithContext('Completed readOne', {
        ...context,
        userName: user.name,
      });

      return this.toUser(user);
    } catch (error) {
      if (!(error instanceof UserNotFoundError)) {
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
}
```

### Viewing Logs

**Loki**: Access logs through Grafana at your Loki URL
**Datadog**: View logs in the Datadog Logs dashboard

Both destinations receive the same structured log data with all context fields for filtering and analysis.

## Observability

This application uses a comprehensive observability stack with three pillars:

### 1. Logging (Loki + Datadog Logs)

Structured logging provides detailed information about application behavior and errors.

**See `log.md` for complete logging patterns**

- CustomLoggerService for structured logging
- Log context with requestId, userId, module, method
- Output to Loki (LGTM stack) and Datadog Logs
- Error logging with stack traces

### 2. Tracing (Tempo + Datadog APM)

Distributed tracing tracks requests across services and external dependencies.

**See `trace.md` for complete tracing patterns**

- OpenTelemetry for instrumentation
- Automatic HTTP and database tracing
- Manual span creation for business operations
- Output to Tempo (LGTM stack) and Datadog APM
- Trace context propagation across HTTP and RabbitMQ

### 3. Metrics (Prometheus/Mimir + Datadog Metrics)

Metrics provide quantitative data about performance and resource usage.

**See `metric.md` for complete metrics patterns**

- CustomMetricsService for metrics collection
- Counter, Gauge, Histogram, Summary metric types
- RED method (Rate, Errors, Duration) for services
- Output to Prometheus/Mimir (LGTM stack) and Datadog Metrics
- /metrics endpoint for Prometheus scraping

### Integration in Services

All three pillars work together in service methods:

```typescript
async readOne(values: ModuleNameReadOneInput): Promise<ModuleName> {
  // TRACING: Wrap operation in span
  return await this.tracingService.traceAsync(
    'ModuleNameService.readOne',
    async (span) => {
      // METRICS: Track operation timing
      const startTime = Date.now();

      // LOGGING: Create context
      const context = {
        module: 'ModuleNameService',
        method: 'readOne',
        requestId: values.requestId,
        userId: values.userId,
        traceId: values.traceId,
        spanId: values.spanId,
        id: values.id,
      };

      // TRACING: Add span attributes
      span.setAttributes({
        'service.name': 'ModuleNameService',
        'service.method': 'readOne',
        'resource.id': values.id,
      });

      // LOGGING: Log method start
      this.logger.logWithContext('Starting readOne', context);

      try {
        const entity = await this.repository.findOne({
          where: { id: values.id },
        });

        if (!entity) {
          // METRICS: Count not found errors
          this.metricsService.incrementCounter('resource_not_found_total', {
            service: 'ModuleNameService',
            method: 'readOne',
          });

          // TRACING: Add event to span
          span.addEvent('resource.not_found', { 'resource.id': values.id });

          // LOGGING: Log error
          this.logger.errorWithContext(`Resource not found: ${values.id}`, '', context);

          throw new ModuleNameNotFoundError(values.id);
        }

        // METRICS: Record success duration
        const duration = (Date.now() - startTime) / 1000;
        this.metricsService.recordHistogram('service_method_duration_seconds', duration, {
          service: 'ModuleNameService',
          method: 'readOne',
          status: 'success',
        });

        // TRACING: Add success attributes
        span.setAttributes({
          'resource.found': true,
          'resource.name': entity.name,
        });

        // LOGGING: Log completion
        this.logger.logWithContext('Completed readOne', context);

        return this.toModuleName(entity);
      } catch (error) {
        // METRICS: Count errors
        this.metricsService.incrementCounter('service_errors_total', {
          service: 'ModuleNameService',
          method: 'readOne',
          error_type: error.constructor.name,
        });

        // TRACING: Record exception
        if (!(error instanceof ModuleNameNotFoundError)) {
          span.recordException(error as Error);
        }

        // LOGGING: Log error
        if (!(error instanceof ModuleNameNotFoundError)) {
          this.logger.errorWithContext(
            'Error in readOne',
            error instanceof Error ? error.stack || '' : String(error),
            { ...context, error: error instanceof Error ? error.message : String(error) },
          );
        }

        throw error;
      }
    },
  );
}
```

### Correlation

All three systems use common identifiers for correlation:

- **requestId**: Unique ID for each HTTP request
- **userId**: Authenticated user ID
- **traceId**: OpenTelemetry trace ID
- **spanId**: OpenTelemetry span ID

This allows you to:
1. Find a trace in Tempo/Datadog APM
2. Use the traceId to find related logs in Loki/Datadog Logs
3. Use the requestId to find related metrics in Prometheus/Datadog Metrics
4. Investigate issues across all three systems with full context
