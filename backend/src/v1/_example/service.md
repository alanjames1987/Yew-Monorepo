# NestJS Service Standards

This document outlines the patterns and conventions for implementing service layer logic in this NestJS application.

## Overview

Services contain all business logic, data access, and domain operations. They should be independent of the HTTP layer (no HTTP exceptions) and return domain objects (not entity instances). Services communicate errors through custom error classes.

## File Structure

### File Naming
- **Service files**: `{module-name}.service.ts`

### Class Naming
- **Services**: `{PascalCase}Service` (e.g., `IntegrationService`, `UserService`)

## Service Structure

### Basic Template

```typescript
import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';

import {
  CustomError1,
  CustomError2,
} from './module-name.error';

// Domain Types

export interface ModuleName {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  // ... other fields
}

export interface ModuleNameFilter {
  q?: string;
  status?: string;
  // ... other filter fields
}

export interface ModuleNameReadManyInput {
  user?: any;
  requestId?: string;
  userId?: string;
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
  requestId?: string;
  userId?: string;
  id: string;
}

// Service

@Injectable()
export class ModuleNameService {
  constructor(
    private readonly logger: CustomLoggerService,
    // ... other dependencies (repositories, etc.)
  ) {}

  /**
   * Convert Entity to domain object
   * @param entity - The entity from database
   * @returns Plain object matching domain interface
   */
  private toModuleName(entity: ModuleNameEntity): ModuleName {
    return {
      id: entity.id,
      name: entity.name,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      // ... other fields
    };
  }

  /**
   * Retrieve multiple resources with filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of domain objects
   */
  async readMany(
    values: ModuleNameReadManyInput,
  ): Promise<ModuleNameReadManyOutput> {
    const context = {
      module: 'ModuleNameService',
      method: 'readMany',
      requestId: values.requestId,
      userId: values.userId,
    };

    this.logger.logWithContext('Starting readMany', context);

    try {
      // Fetch entities from database
      const entities = await this.repository.find({
        where: values.filter,
        skip: values.skip,
        take: values.limit,
      });

      const results = entities.map(entity => this.toModuleName(entity));

      this.logger.logWithContext('Completed readMany', {
        ...context,
        total: results.length,
      });

      return {
        total: results.length,
        results,
      };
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

  /**
   * Retrieve a single resource by ID
   * @param values - Input containing the identifier
   * @returns The domain object
   * @throws {CustomError1} When resource not found
   * @throws {CustomError2} When another condition occurs
   */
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
      const entity = await this.repository.findOne({
        where: { id: values.id },
      });

      if (!entity) {
        this.logger.errorWithContext(
          `Resource not found: ${values.id}`,
          '',
          context,
        );
        throw new CustomError1(values.id);
      }

      this.logger.logWithContext('Completed readOne', {
        ...context,
        name: entity.name,
      });

      return this.toModuleName(entity);
    } catch (error) {
      // Don't log the same error twice
      if (!(error instanceof CustomError1)) {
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

## Core Patterns

### Service Decorator

```typescript
@Injectable()
export class ModuleNameService {
  // Implementation
}
```

All services must use the `@Injectable()` decorator to enable dependency injection.

### Constructor Injection

```typescript
constructor(
  private readonly logger: CustomLoggerService,
  private readonly repository: ModuleNameRepository,
  private readonly otherService: OtherService,
) {}
```

**Patterns**:
- Use `private readonly` for all dependencies
- Logger is always the first dependency
- Repository injections come next
- Other service dependencies follow

## Domain Interfaces

### Domain Object Interface

Domain interfaces represent the shape of data your service works with and returns. They are NOT entity classes.

```typescript
export interface ModuleName {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}
```

**Patterns**:
- Use `export interface` (not classes)
- Name matches the domain concept (e.g., `User`, `Integration`, `Order`)
- Contains only the fields needed by consumers of the service
- May be a subset of entity fields (exclude internal fields)
- Plain TypeScript types (string, number, Date, etc.)

### Filter Interface

```typescript
export interface ModuleNameFilter {
  q?: string;              // Search query
  status?: string;         // Status filter
  category?: string;       // Category filter
  createdAfter?: Date;     // Date range filters
  // ... other filter fields
}
```

**Patterns**:
- Name ends with `Filter`
- All fields are optional
- Represents the filterable fields for query operations

### Input/Output Interfaces

```typescript
export interface ModuleNameReadManyInput {
  user?: any;           // User context (for authorization)
  requestId?: string;   // Request ID (for logging)
  userId?: string;      // User ID (for logging)
  filter?: ModuleNameFilter;
  skip?: number;        // Pagination offset
  limit?: number;       // Pagination limit
  sortKey?: string;     // Sort field
  sortValue?: string;   // Sort direction ('asc' | 'desc')
}

export interface ModuleNameReadManyOutput {
  total: number;
  results: ModuleName[];
}
```

**Patterns**:
- Name ends with `Input` or `Output`
- Input interfaces always include:
  - `user?: any` - For authorization
  - `requestId?: string` - For logging/tracing
  - `userId?: string` - For logging
- All service methods accept a single input object (never multiple parameters)
- Output interfaces specify the exact return structure
- Use domain interfaces for result types (not entities)

## Entity to Domain Conversion

### Conversion Helper Method

```typescript
/**
 * Convert Entity to domain object
 * @param entity - The entity from database
 * @returns Plain object matching domain interface
 */
private toModuleName(entity: ModuleNameEntity): ModuleName {
  return {
    id: entity.id,
    name: entity.name,
    description: entity.description,
    status: entity.status,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}
```

**Patterns**:
- Method name: `to{DomainName}` (e.g., `toUser`, `toIntegration`)
- Marked as `private`
- Takes entity as input
- Returns plain object matching domain interface
- Includes JSDoc comment
- May perform transformation logic (formatting, filtering, etc.)

### Usage

```typescript
async readOne(values: ModuleNameReadOneInput): Promise<ModuleName> {
  const entity = await this.repository.findOne({ where: { id: values.id } });

  if (!entity) {
    throw new NotFoundError(values.id);
  }

  // Convert entity to domain object before returning
  return this.toModuleName(entity);
}
```

**Key Points**:
- Always convert entities to domain objects before returning
- Never return entity instances directly
- Services return plain objects, not class instances

## Standard CRUD Methods

### readMany - List Resources

```typescript
/**
 * Retrieve multiple resources with filtering and pagination
 * @param values - Input parameters including optional filters and pagination
 * @returns Object containing total count and array of domain objects
 */
async readMany(
  values: ModuleNameReadManyInput,
): Promise<ModuleNameReadManyOutput> {
  const context = {
    module: 'ModuleNameService',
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
      order: {
        [values.sortKey || 'createdAt']: values.sortValue || 'DESC',
      },
    });

    // Convert to domain objects
    const results = entities.map(entity => this.toModuleName(entity));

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

### readOne - Get Single Resource

```typescript
/**
 * Retrieve a single resource by ID
 * @param values - Input containing the identifier
 * @returns The domain object
 * @throws {NotFoundError} When resource not found
 */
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
    const entity = await this.repository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      this.logger.errorWithContext(
        `Resource not found: ${values.id}`,
        '',
        context,
      );
      throw new NotFoundError(values.id);
    }

    this.logger.logWithContext('Completed readOne', {
      ...context,
      name: entity.name,
    });

    return this.toModuleName(entity);
  } catch (error) {
    if (!(error instanceof NotFoundError)) {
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

### createOne - Create Resource

```typescript
export interface ModuleNameCreateOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  name: string;
  description?: string;
}

/**
 * Create a new resource
 * @param values - Input containing the resource data
 * @returns The created domain object
 * @throws {ValidationError} When input data is invalid
 */
async createOne(values: ModuleNameCreateOneInput): Promise<ModuleName> {
  const context = {
    module: 'ModuleNameService',
    method: 'createOne',
    requestId: values.requestId,
    userId: values.userId,
  };

  this.logger.logWithContext('Starting createOne', context);

  try {
    // Validate input
    if (!values.name || values.name.trim() === '') {
      throw new ValidationError('Name is required');
    }

    // Create entity
    const entity = this.repository.create({
      name: values.name,
      description: values.description,
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Save to database
    await this.repository.save(entity);

    this.logger.logWithContext('Completed createOne', {
      ...context,
      id: entity.id,
    });

    return this.toModuleName(entity);
  } catch (error) {
    if (!(error instanceof ValidationError)) {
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

### updateOne - Update Resource

```typescript
export interface ModuleNameUpdateOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  id: string;
  name?: string;
  description?: string;
}

/**
 * Update an existing resource
 * @param values - Input containing the resource ID and updated fields
 * @returns The updated domain object
 * @throws {NotFoundError} When resource not found
 * @throws {ValidationError} When input data is invalid
 */
async updateOne(values: ModuleNameUpdateOneInput): Promise<ModuleName> {
  const context = {
    module: 'ModuleNameService',
    method: 'updateOne',
    requestId: values.requestId,
    userId: values.userId,
    id: values.id,
  };

  this.logger.logWithContext('Starting updateOne', context);

  try {
    // Find existing entity
    const entity = await this.repository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      this.logger.errorWithContext(
        `Resource not found: ${values.id}`,
        '',
        context,
      );
      throw new NotFoundError(values.id);
    }

    // Update fields
    if (values.name !== undefined) {
      entity.name = values.name;
    }
    if (values.description !== undefined) {
      entity.description = values.description;
    }
    entity.updatedAt = new Date();

    // Save changes
    await this.repository.save(entity);

    this.logger.logWithContext('Completed updateOne', {
      ...context,
      name: entity.name,
    });

    return this.toModuleName(entity);
  } catch (error) {
    if (!(error instanceof NotFoundError)) {
      this.logger.errorWithContext(
        'Error in updateOne',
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

### deleteOne - Delete Resource

```typescript
export interface ModuleNameDeleteOneInput {
  user?: any;
  requestId?: string;
  userId?: string;
  id: string;
}

/**
 * Delete a resource
 * @param values - Input containing the resource ID
 * @returns The deleted domain object
 * @throws {NotFoundError} When resource not found
 */
async deleteOne(values: ModuleNameDeleteOneInput): Promise<ModuleName> {
  const context = {
    module: 'ModuleNameService',
    method: 'deleteOne',
    requestId: values.requestId,
    userId: values.userId,
    id: values.id,
  };

  this.logger.logWithContext('Starting deleteOne', context);

  try {
    // Find existing entity
    const entity = await this.repository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      this.logger.errorWithContext(
        `Resource not found: ${values.id}`,
        '',
        context,
      );
      throw new NotFoundError(values.id);
    }

    // Convert to domain object before deleting
    const result = this.toModuleName(entity);

    // Delete from database
    await this.repository.remove(entity);

    this.logger.logWithContext('Completed deleteOne', {
      ...context,
      name: result.name,
    });

    return result;
  } catch (error) {
    if (!(error instanceof NotFoundError)) {
      this.logger.errorWithContext(
        'Error in deleteOne',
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

## Logging

### Log Context Structure

Every method should create a logging context:

```typescript
const context = {
  module: 'ModuleNameService',
  method: 'methodName',
  requestId: values.requestId,
  userId: values.userId,
  // Add method-specific fields
  id: values.id,
  domain: values.domain,
};
```

### Logging Pattern

```typescript
async methodName(values: Input): Promise<Output> {
  const context = {
    module: 'ModuleNameService',
    method: 'methodName',
    requestId: values.requestId,
    userId: values.userId,
  };

  // Log method start
  this.logger.logWithContext('Starting methodName', context);

  try {
    // Business logic
    const result = await this.doSomething();

    // Log method completion with result summary
    this.logger.logWithContext('Completed methodName', {
      ...context,
      resultCount: result.length,
    });

    return result;
  } catch (error) {
    // Log errors with stack trace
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

### Avoiding Duplicate Logging

```typescript
try {
  if (!entity) {
    // Log specific error
    this.logger.errorWithContext(
      `Resource not found: ${values.id}`,
      '',
      context,
    );
    throw new NotFoundError(values.id);
  }

  return this.toModuleName(entity);
} catch (error) {
  // Only log if not already logged
  if (!(error instanceof NotFoundError)) {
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

See `log.md` for complete logging patterns.

## Error Handling

### Throwing Custom Errors

```typescript
import {
  NotFoundError,
  ValidationError,
} from './module-name.error';

// In service method
if (!entity) {
  throw new NotFoundError(values.id);
}

if (!values.name) {
  throw new ValidationError('Name is required');
}
```

**Patterns**:
- Import custom errors from `module-name.error.ts`
- Never throw HTTP exceptions (NotFoundException, BadRequestException, etc.)
- Throw custom error classes that extend `Error`
- Include relevant context in error constructors
- Controllers will translate these to HTTP exceptions

See `error.md` for complete error patterns.

## Method Naming Conventions

Standard method names:
- `readMany()` - List/filtering/sorting operations
- `readOne()` - Get single entity
- `createOne()` - Create new entity
- `updateOne()` - Update existing entity
- `deleteOne()` - Delete entity

For non-CRUD operations, use descriptive verb+noun names:
- `processOrder()`, `sendEmail()`, `generateReport()`, `calculateTotal()`

## JSDoc Documentation

### Complete Example

```typescript
/**
 * Retrieve a single resource by ID
 * @param values - Input containing the identifier and request context
 * @returns The domain object with all fields
 * @throws {NotFoundError} When resource with the given ID does not exist
 * @throws {ForbiddenError} When user lacks permission to access resource
 */
async readOne(values: ModuleNameReadOneInput): Promise<ModuleName> {
  // Implementation
}
```

**Required Elements**:
- Method description (one line summary)
- `@param` for the input parameter with description
- `@returns` describing what is returned
- `@throws` for each custom error that can be thrown

## Best Practices

### Do
- ✅ Use `@Injectable()` decorator
- ✅ Define domain interfaces for all data shapes
- ✅ Use single input object pattern (never multiple parameters)
- ✅ Always include `user`, `requestId`, `userId` in input interfaces
- ✅ Create `to{DomainName}` helper methods to convert entities
- ✅ Return domain objects, not entity instances
- ✅ Log at method start, end, and on errors
- ✅ Include pagination fields in `readMany` inputs
- ✅ Return `{ total, results }` structure for list operations
- ✅ Use custom error classes from error file
- ✅ Document all public methods with JSDoc
- ✅ Log important business events and state changes

### Don't
- ❌ Don't throw HTTP exceptions (use custom errors)
- ❌ Don't return entity instances (use domain objects)
- ❌ Don't use multiple method parameters (use input objects)
- ❌ Don't skip logging (start, end, errors)
- ❌ Don't use `any` type (except for `user` context)
- ❌ Don't expose database details to controllers
- ❌ Don't mix HTTP concerns into services
- ❌ Don't log the same error multiple times
- ❌ Don't forget to convert entities to domain objects

## Related Documentation

- **Controller patterns**: See `controller.md`
- **DTO patterns**: See `dto.md`
- **Error patterns**: See `error.md`
- **Logging patterns**: See `log.md`
- **Entity patterns**: See `entity.md`
- **Async patterns**: See `async.md`
