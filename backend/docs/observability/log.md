# Logging Standards

Structured logging to Loki and Datadog using `CustomLoggerService`. All logs include request context automatically via `ContextService`.

## Log Message Structure

All log messages use the `createLogs` helper to create structured log objects with unique codes and human-readable messages.

```typescript
// module-name.log.ts
import { createLogs } from '../logger/create-logs.helper';

export const userLogs = createLogs('userLogs', {
  userCreationStarting: 'User creation process initiated',
  userCreationComplete: 'User successfully created in database',
  userNotFoundInCache: 'User lookup in cache returned no results',
  userValidationFailed: 'User input validation failed',
});
```

The `createLogs` helper automatically creates structured log objects:
```typescript
{
  code: 'userLogs.userCreationStarting',
  message: 'User creation process initiated'
}
```

When logged, this appears as:
- **Console**: `userLogs.userCreationStarting: User creation process initiated`
- **Loki/Datadog**: Structured JSON with separate `logCode` and `message` fields for precise filtering

## Basic Pattern

Every service method logs start, completion, and errors.

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { userLogs } from './user.log';

@Injectable()
export class UserService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  async readOne(values: UserReadOneInput): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),  // Gets requestId, userId, traceId, spanId
      id: values.id,
    };

    this.logger.logWithContext(userLogs.readOneStarting, context);

    try {
      const entity = await this.repository.findOne({ where: { id: values.id } });

      if (!entity) {
        this.logger.errorWithContext(userLogs.userNotFoundError, '', context);
        throw new UserNotFoundError(values.id);
      }

      this.logger.logWithContext(userLogs.readOneComplete, context);
      return this.toUser(entity);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          userLogs.readOneUnexpectedError,
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }
}
```

## Logging Methods

All logging methods accept either a log object (from `createLogs`) or a plain string. Always prefer log objects for consistency.

**logWithContext(message, context)**
Info logs for method start/completion and state changes.
- `message`: Log object from `.log.ts` file or string
- `context`: LogContext with module, method, and additional data

**errorWithContext(message, trace, context)**
Error logs with stack trace.
- `message`: Log object from `.log.ts` file or string
- `trace`: Error stack trace (pass `error.stack || ''`)
- `context`: LogContext with module, method, and additional data

**warnWithContext(message, context)**
Warnings for deprecated features or potential issues.
- `message`: Log object from `.log.ts` file or string
- `context`: LogContext with module, method, and additional data

**debugWithContext(message, context)**
Debug information for development.
- `message`: Log object from `.log.ts` file or string
- `context`: LogContext with module, method, and additional data

## Context Structure

Every log needs:
- `module` - Service class name
- `method` - Method name
- `...this.contextService.getLoggingContext()` - Automatic requestId, userId, traceId, spanId
- Additional fields - IDs, counts, status, etc.

## Creating Log Files

Each module must have a `module-name.log.ts` file that defines all log messages for that module.

**File structure:**
```
src/
  user/
    user.service.ts
    user.controller.ts
    user.error.ts
    user.log.ts          ← Log messages here
```

**Creating the log file:**
```typescript
// user.log.ts
import { createLogs } from '../common/logger/create-logs.helper';

export const userLogs = createLogs('userLogs', {
  // readOne method
  readOneStarting: 'User retrieval by ID initiated',
  readOneComplete: 'User successfully retrieved from database',
  readOneUnexpectedError: 'Unexpected error during user retrieval',
  userNotFoundError: 'User ID not found in database',

  // createOne method
  createOneStarting: 'User creation process initiated',
  createOneComplete: 'User successfully created in database',
  createOneValidationFailed: 'User creation validation failed',
  createOneDuplicateEmail: 'User creation failed due to duplicate email',

  // updateOne method
  updateOneStarting: 'User update process initiated',
  updateOneComplete: 'User successfully updated in database',
  updateOneNotFound: 'User update failed - ID not found',

  // deleteOne method
  deleteOneStarting: 'User deletion process initiated',
  deleteOneComplete: 'User successfully deleted from database',
});
```

**Naming conventions:**
- Log constant names: `camelCase` describing the log (e.g., `userCreationStarting`)
- Namespace: Same as the file/module name (e.g., `'userLogs'`)
- Messages: Human-readable, specific to the operation
- Group by method using comments for organization

## Anti-Patterns

**❌ Don't log the same error twice**
Check error type before logging in catch blocks.

```typescript
// Bad - logs error twice
if (!entity) {
  this.logger.errorWithContext('Not found', '', context);
  throw new NotFoundError(id);
}
// Catch logs it again!

// Good - skip known errors in catch
catch (error) {
  if (!(error instanceof NotFoundError)) {
    this.logger.errorWithContext('Error', error.stack, context);
  }
  throw error;
}
```

**❌ Don't use console.log**
Always use `CustomLoggerService` methods.

**❌ Don't use duplicate log messages**
Every log message should be unique across the codebase. This makes logs searchable and helps identify exactly where a log came from.

All log messages must be defined in `.log.ts` files using the `createLogs` helper. Each module must have its own `.log.ts` file.

```typescript
// Bad - same message in multiple places
this.logger.logWithContext('Processing request', context);  // Used in 10 different services
this.logger.logWithContext('Operation completed', context);  // Used everywhere

// Bad - string literals even if unique
this.logger.logWithContext('User creation starting', context);  // Not using log objects

// Good - log objects with unique codes and messages
this.logger.logWithContext(userLogs.userCreationStarting, context);
this.logger.logWithContext(userLogs.userCreationComplete, context);
```

**Benefits of log objects with unique codes:**
- **Searchable in code**: Search for `userCreationStarting` to find the definition and all usages
- **Searchable in logs**: Filter by `logCode:"userLogs.userCreationStarting"` in Loki/Datadog
- **Structured data**: Separate `logCode` and `message` fields for precise queries
- **Easier debugging**: Instantly identify which service and method produced a log
- **Better alerting**: Create alerts based on specific log codes
- **Type-safe**: TypeScript autocomplete prevents typos

**❌ Don't log sensitive data**
Never log passwords, tokens, credit cards, API keys.

**❌ Don't pass requestId/userId manually**
Use `ContextService.getLoggingContext()` instead.

```typescript
// Bad - manual context
const context = {
  module: 'UserService',
  method: 'readOne',
  requestId: values.requestId,  // Don't pass these manually
  userId: values.userId,
};

// Good - use ContextService
const context = {
  module: 'UserService',
  method: 'readOne',
  ...this.contextService.getLoggingContext(),  // Automatic
};
```

**Other mistakes:**
- ❌ Forgetting to log method start and completion
- ❌ Not including error stack traces
- ❌ Missing ContextService in constructor
