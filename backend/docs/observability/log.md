# Logging Standards

Structured logging to Loki and Datadog using `CustomLoggerService`. All logs include request context automatically via `ContextService`.

## Basic Pattern

Every service method logs start, completion, and errors.

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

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

    this.logger.logWithContext('Starting readOne', context);

    try {
      const entity = await this.repository.findOne({ where: { id: values.id } });

      if (!entity) {
        this.logger.errorWithContext(`User not found: ${values.id}`, '', context);
        throw new UserNotFoundError(values.id);
      }

      this.logger.logWithContext('Completed readOne', context);
      return this.toUser(entity);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          'Error in readOne',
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

**logWithContext(message, context)**
Info logs for method start/completion and state changes.

**errorWithContext(message, trace, context)**
Error logs with stack trace. Pass `error.stack || ''` as trace.

**warnWithContext(message, context)**
Warnings for deprecated features or potential issues.

**debugWithContext(message, context)**
Debug information for development.

## Context Structure

Every log needs:
- `module` - Service class name
- `method` - Method name
- `...this.contextService.getLoggingContext()` - Automatic requestId, userId, traceId, spanId
- Additional fields - IDs, counts, status, etc.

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
