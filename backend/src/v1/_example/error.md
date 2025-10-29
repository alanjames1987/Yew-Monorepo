# NestJS Error Handling Standards

This document outlines the patterns and conventions for implementing error handling in this NestJS application.

## Overview

Error handling in this application follows a layered approach:
- **Services** throw custom error classes
- **Controllers** translate custom errors to HTTP exceptions
- **Error files** define custom error classes and error codes

This separation keeps business logic (services) independent of HTTP concerns.

## File Structure

### File Naming
- **Error files**: `{module-name}.error.ts`

### Class Naming
- **Error classes**: `{ModuleName}{Description}Error`
- Examples: `IntegrationNotFoundError`, `UserValidationError`, `OrderProcessingError`

## Error File Structure

### Basic Template

```typescript
/**
 * Error codes for the ModuleName module
 * Used for logging, monitoring, and error tracking
 */
export const ERROR_CODES = {
  NOT_FOUND: 'moduleName.notFound',
  VALIDATION_FAILED: 'moduleName.validationFailed',
  PROCESSING_ERROR: 'moduleName.processingError',
  MANIFEST_PARSE_ERROR: 'moduleName.manifestParseError',
} as const;

/**
 * Thrown when a resource is not found
 */
export class ModuleNameNotFoundError extends Error {
  constructor(public id: string) {
    super(`ModuleName with ID '${id}' not found`);
    this.name = ERROR_CODES.NOT_FOUND;
  }
}

/**
 * Thrown when validation fails
 */
export class ModuleNameValidationError extends Error {
  constructor(public field: string, public reason: string) {
    super(`Validation failed for field '${field}': ${reason}`);
    this.name = ERROR_CODES.VALIDATION_FAILED;
  }
}

/**
 * Thrown when processing fails with underlying error
 */
export class ModuleNameProcessingError extends Error {
  constructor(
    public resourceId: string,
    public originalError: Error,
  ) {
    super(
      `Failed to process ModuleName '${resourceId}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.PROCESSING_ERROR;
  }
}
```

## Error Code Patterns

### Structure

```typescript
export const ERROR_CODES = {
  DESCRIPTIVE_NAME: 'moduleName.descriptiveName',
  ANOTHER_ERROR: 'moduleName.anotherError',
} as const;
```

**Patterns**:
- Constant object named `ERROR_CODES`
- Use `as const` assertion for type safety
- Keys are SCREAMING_SNAKE_CASE
- Values use dot notation: `moduleName.errorType`
- Format: `{camelCaseModuleName}.{camelCaseErrorType}`

### Examples

```typescript
export const ERROR_CODES = {
  // Resource errors
  NOT_FOUND: 'integration.notFound',
  ALREADY_EXISTS: 'integration.alreadyExists',

  // Validation errors
  INVALID_INPUT: 'integration.invalidInput',
  MISSING_FIELD: 'integration.missingField',

  // Processing errors
  PARSE_ERROR: 'integration.parseError',
  PROCESSING_FAILED: 'integration.processingFailed',

  // External errors
  API_ERROR: 'integration.apiError',
  NETWORK_ERROR: 'integration.networkError',
} as const;
```

## Custom Error Classes

### Basic Error Class

```typescript
export class ModuleNameNotFoundError extends Error {
  constructor(public id: string) {
    super(`ModuleName with ID '${id}' not found`);
    this.name = ERROR_CODES.NOT_FOUND;
  }
}
```

**Patterns**:
- Extend the base `Error` class
- Class name ends with `Error`
- Constructor parameters are `public` (creates properties automatically)
- Call `super()` with descriptive message
- Set `this.name` to error code from `ERROR_CODES`
- Include context variables in message using template literals

### Error with Multiple Parameters

```typescript
export class IntegrationValidationError extends Error {
  constructor(
    public domain: string,
    public field: string,
    public reason: string,
  ) {
    super(
      `Integration '${domain}' validation failed for field '${field}': ${reason}`,
    );
    this.name = ERROR_CODES.VALIDATION_FAILED;
  }
}
```

### Error Wrapping Another Error

```typescript
export class IntegrationManifestParseError extends Error {
  constructor(
    public domain: string,
    public originalError: Error,
  ) {
    super(
      `Failed to parse manifest for integration '${domain}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.MANIFEST_PARSE_ERROR;
  }
}
```

**Patterns**:
- Store original error as public property
- Include original error message in super() call
- Provides context about what operation failed
- Preserves error chain for debugging

### Error with Complex Context

```typescript
export class OrderProcessingError extends Error {
  constructor(
    public orderId: string,
    public userId: string,
    public step: string,
    public originalError: Error,
  ) {
    super(
      `Failed to process order '${orderId}' for user '${userId}' at step '${step}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.PROCESSING_FAILED;
  }
}
```

## Error Categories

### Not Found Errors

```typescript
export class ResourceNotFoundError extends Error {
  constructor(public id: string) {
    super(`Resource with ID '${id}' not found`);
    this.name = ERROR_CODES.NOT_FOUND;
  }
}
```

**Maps to**: `NotFoundException` (404)

### Validation Errors

```typescript
export class ResourceValidationError extends Error {
  constructor(public field: string, public reason: string) {
    super(`Validation failed for '${field}': ${reason}`);
    this.name = ERROR_CODES.VALIDATION_FAILED;
  }
}
```

**Maps to**: `BadRequestException` (400)

### Conflict Errors

```typescript
export class ResourceAlreadyExistsError extends Error {
  constructor(public identifier: string) {
    super(`Resource with identifier '${identifier}' already exists`);
    this.name = ERROR_CODES.ALREADY_EXISTS;
  }
}
```

**Maps to**: `ConflictException` (409)

### Authorization Errors

```typescript
export class ResourceUnauthorizedError extends Error {
  constructor(public userId: string, public resourceId: string) {
    super(`User '${userId}' is not authorized to access resource '${resourceId}'`);
    this.name = ERROR_CODES.UNAUTHORIZED;
  }
}
```

**Maps to**: `UnauthorizedException` (401)

### Forbidden Errors

```typescript
export class ResourceForbiddenError extends Error {
  constructor(public userId: string, public action: string) {
    super(`User '${userId}' does not have permission to '${action}'`);
    this.name = ERROR_CODES.FORBIDDEN;
  }
}
```

**Maps to**: `ForbiddenException` (403)

### Processing Errors

```typescript
export class ResourceProcessingError extends Error {
  constructor(public id: string, public operation: string, public originalError: Error) {
    super(`Failed to ${operation} resource '${id}': ${originalError.message}`);
    this.name = ERROR_CODES.PROCESSING_FAILED;
  }
}
```

**Maps to**: `InternalServerErrorException` (500)

## Usage in Services

### Throwing Errors

```typescript
import {
  IntegrationNotFoundError,
  IntegrationValidationError,
  IntegrationManifestParseError,
} from './integration.error';

@Injectable()
export class IntegrationService {
  async readOne(values: IntegrationReadOneInput): Promise<Integration> {
    const entity = await this.repository.findOne({
      where: { domain: values.domain },
    });

    if (!entity) {
      // Throw custom error with context
      throw new IntegrationNotFoundError(values.domain);
    }

    return this.toIntegration(entity);
  }

  async createOne(values: IntegrationCreateOneInput): Promise<Integration> {
    // Validation
    if (!values.domain || values.domain.trim() === '') {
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
      throw new IntegrationAlreadyExistsError(values.domain);
    }

    // Create resource
    const entity = await this.repository.save({
      domain: values.domain,
      name: values.name,
    });

    return this.toIntegration(entity);
  }

  async parseManifest(values: ParseManifestInput): Promise<Manifest> {
    try {
      const manifest = JSON.parse(values.manifestJson);
      return manifest;
    } catch (error) {
      // Wrap error with context
      throw new IntegrationManifestParseError(
        values.domain,
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }
}
```

## Usage in Controllers

### Translating to HTTP Exceptions

```typescript
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  NotFoundException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import {
  IntegrationNotFoundError,
  IntegrationValidationError,
  IntegrationAlreadyExistsError,
  IntegrationManifestParseError,
} from './integration.error';

@Controller({ version: '1', path: 'integration' })
export class IntegrationController {
  constructor(private readonly integrationService: IntegrationService) {}

  @Get(':domain')
  async readOne(
    @Req() req: BaseRequest,
    @Param('domain') domain: string,
  ): Promise<IntegrationReadOneResponseDTO> {
    try {
      const result = await this.integrationService.readOne({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        domain,
      });

      return new IntegrationReadOneResponseDTO({ result });
    } catch (error) {
      // Translate custom error to HTTP exception
      if (error instanceof IntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Post()
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: IntegrationCreateOneBodyDTO,
  ): Promise<IntegrationCreateOneResponseDTO> {
    try {
      const result = await this.integrationService.createOne({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        domain: body.domain,
        name: body.name,
      });

      return new IntegrationCreateOneResponseDTO({ result });
    } catch (error) {
      // Translate multiple error types
      if (error instanceof IntegrationValidationError) {
        throw new BadRequestException(error.message);
      }
      if (error instanceof IntegrationAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      if (error instanceof IntegrationManifestParseError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
```

### Error Translation Pattern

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
  if (error instanceof CustomError3) {
    throw new ConflictException(error.message);
  }
  // Unknown error - let NestJS handle it
  throw error;
}
```

## Error to HTTP Status Code Mapping

| Custom Error Type | HTTP Exception | Status Code | Use Case |
|------------------|----------------|-------------|----------|
| `NotFoundError` | `NotFoundException` | 404 | Resource doesn't exist |
| `ValidationError` | `BadRequestException` | 400 | Invalid input data |
| `AlreadyExistsError` | `ConflictException` | 409 | Duplicate resource |
| `UnauthorizedError` | `UnauthorizedException` | 401 | Authentication failed |
| `ForbiddenError` | `ForbiddenException` | 403 | Insufficient permissions |
| `ProcessingError` | `InternalServerErrorException` | 500 | Internal processing failed |
| `ParseError` | `BadRequestException` | 400 | Invalid format/syntax |

## JSDoc Documentation

Add JSDoc comments to error classes:

```typescript
/**
 * Thrown when an integration with the specified domain cannot be found
 */
export class IntegrationNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Integration with domain '${domain}' not found`);
    this.name = ERROR_CODES.NOT_FOUND;
  }
}

/**
 * Thrown when integration manifest parsing fails
 */
export class IntegrationManifestParseError extends Error {
  constructor(
    public domain: string,
    public originalError: Error,
  ) {
    super(
      `Failed to parse manifest for integration '${domain}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.MANIFEST_PARSE_ERROR;
  }
}
```

## Complete Example

### integration.error.ts

```typescript
/**
 * Error codes for the Integration module
 */
export const ERROR_CODES = {
  NOT_FOUND: 'integration.notFound',
  ALREADY_EXISTS: 'integration.alreadyExists',
  VALIDATION_FAILED: 'integration.validationFailed',
  MANIFEST_PARSE_ERROR: 'integration.manifestParseError',
  MANIFEST_FETCH_ERROR: 'integration.manifestFetchError',
  ICON_FETCH_ERROR: 'integration.iconFetchError',
} as const;

/**
 * Thrown when an integration with the specified domain cannot be found
 */
export class IntegrationNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Integration with domain '${domain}' not found`);
    this.name = ERROR_CODES.NOT_FOUND;
  }
}

/**
 * Thrown when an integration with the specified domain already exists
 */
export class IntegrationAlreadyExistsError extends Error {
  constructor(public domain: string) {
    super(`Integration with domain '${domain}' already exists`);
    this.name = ERROR_CODES.ALREADY_EXISTS;
  }
}

/**
 * Thrown when integration validation fails
 */
export class IntegrationValidationError extends Error {
  constructor(
    public domain: string,
    public field: string,
    public reason: string,
  ) {
    super(
      `Integration '${domain}' validation failed for field '${field}': ${reason}`,
    );
    this.name = ERROR_CODES.VALIDATION_FAILED;
  }
}

/**
 * Thrown when integration manifest parsing fails
 */
export class IntegrationManifestParseError extends Error {
  constructor(
    public domain: string,
    public originalError: Error,
  ) {
    super(
      `Failed to parse manifest for integration '${domain}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.MANIFEST_PARSE_ERROR;
  }
}

/**
 * Thrown when integration manifest fetch fails
 */
export class IntegrationManifestFetchError extends Error {
  constructor(
    public domain: string,
    public url: string,
    public originalError: Error,
  ) {
    super(
      `Failed to fetch manifest for integration '${domain}' from '${url}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.MANIFEST_FETCH_ERROR;
  }
}

/**
 * Thrown when integration icon fetch fails
 */
export class IntegrationIconFetchError extends Error {
  constructor(
    public domain: string,
    public originalError: Error,
  ) {
    super(
      `Failed to fetch icon for integration '${domain}': ${originalError.message}`,
    );
    this.name = ERROR_CODES.ICON_FETCH_ERROR;
  }
}
```

## Best Practices

### Do
- ✅ Define `ERROR_CODES` constant with `as const`
- ✅ Use dot notation for error codes: `moduleName.errorType`
- ✅ Extend base `Error` class
- ✅ Use descriptive class names ending with `Error`
- ✅ Make constructor parameters `public` (auto-creates properties)
- ✅ Include context variables in error messages
- ✅ Set `this.name` to error code
- ✅ Wrap underlying errors and include their messages
- ✅ Add JSDoc comments to error classes
- ✅ Import errors from error file in both services and controllers
- ✅ Translate errors to HTTP exceptions in controllers
- ✅ Always re-throw unknown errors in controllers
- ✅ Log errors before throwing (in services)

### Don't
- ❌ Don't throw HTTP exceptions from services (use custom errors)
- ❌ Don't use generic `Error` class (create custom error classes)
- ❌ Don't lose error context when wrapping errors
- ❌ Don't forget to include original error message when wrapping
- ❌ Don't forget to set `this.name` property
- ❌ Don't use plain strings as error names (use ERROR_CODES)
- ❌ Don't import errors from service files (use error file)
- ❌ Don't catch and swallow errors without logging
- ❌ Don't return error objects (throw them)
- ❌ Don't use different error classes for same error type across modules

## Error Naming Conventions

### Error Code Keys
- Use SCREAMING_SNAKE_CASE
- Be descriptive
- Examples: `NOT_FOUND`, `VALIDATION_FAILED`, `PROCESSING_ERROR`

### Error Code Values
- Use dot notation: `moduleName.errorType`
- Use camelCase for both parts
- Examples: `integration.notFound`, `user.validationFailed`

### Error Class Names
- Format: `{ModuleName}{Description}Error`
- Use PascalCase
- End with `Error`
- Examples: `IntegrationNotFoundError`, `UserValidationError`

## Related Documentation

- **Controller patterns**: See `controller.md` (error translation)
- **Service patterns**: See `service.md` (throwing errors)
- **Logging patterns**: See `log.md` (logging errors)
- **Module structure**: See `module.md`
