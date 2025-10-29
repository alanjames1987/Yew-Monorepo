# NestJS Asynchronous Message Handling with RabbitMQ

This document outlines the coding standards, patterns, and conventions for implementing asynchronous message handling using RabbitMQ in this NestJS application, as observed from the `testing` module.

## Overview

This application uses RabbitMQ for asynchronous event-driven communication between services. NestJS provides built-in microservices support for RabbitMQ through the `@nestjs/microservices` package.

## Module Structure

### File Organization

Each async-enabled module follows this structure:

```
module-name/
├── dto/
│   ├── request.dto.ts
│   └── response.dto.ts
├── entities/                    (optional - if using database)
│   └── module-name.entity.ts
├── README.md                    (optional)
├── module-name.controller.ts    (HTTP endpoints only)
├── module-name.handler.ts       (RabbitMQ event listeners only)
├── module-name.service.ts
├── module-name.module.ts
├── module-name.error.ts
└── module-name.log.ts
```

### Separation of Concerns

- **Controller file** (`module-name.controller.ts`):
  - Handles HTTP requests only
  - Can emit events to RabbitMQ
  - Can call external HTTP APIs
  - Uses standard HTTP decorators (`@Get()`, `@Post()`, etc.)

- **Handler file** (`module-name.handler.ts`):
  - Handles RabbitMQ event listeners only
  - Can emit events to RabbitMQ
  - Can call external HTTP APIs
  - Uses event pattern decorators (`@EventPattern()`, `@MessagePattern()`)

- **Module configuration**: Includes `ClientsModule.register()` for RabbitMQ connection

## Module File (`*.module.ts`)

### Structure

```typescript
import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';

// controllers

import { ModuleNameController } from './module-name.controller';

// handlers

import { ModuleNameHandler } from './module-name.handler';

// services

import { ModuleNameService } from './module-name.service';

import { RABBITMQ_CONNECTION_URL } from '../../config/secrets';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'RABBITMQ_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_CONNECTION_URL],
          queue: 'your_queue_name',
          queueOptions: {
            durable: false,
          },
        },
      },
    ]),
  ],
  controllers: [ModuleNameController, ModuleNameHandler],
  providers: [ModuleNameService],
})
export class ModuleNameModule {}
```

### Patterns

- Import `ClientsModule` and `Transport` from `@nestjs/microservices`
- Register RabbitMQ client using `ClientsModule.register()`
- Use a descriptive name for the service (e.g., `'RABBITMQ_SERVICE'`)
- Set `transport: Transport.RMQ` for RabbitMQ
- Configure connection options:
  - `urls`: Array of RabbitMQ connection URLs (from config/secrets)
  - `queue`: The queue name to connect to
  - `queueOptions`: Queue configuration (e.g., `durable: false`)
- Include both controllers (HTTP) and handlers (events) in the controllers array
- **Important**: Handlers are registered in the `controllers` array, not `providers`
- Use section comments to organize imports: `// controllers`, `// handlers`, `// services`

## Controller File (`*.controller.ts`)

### Structure

```typescript
import { Controller, Get, Post, Body, Inject } from '@nestjs/common';

import { ClientProxy } from '@nestjs/microservices';

import { ApiTags, ApiOkResponse, ApiBody } from '@nestjs/swagger';

import { BaseRequest } from '../../dto/requests';

// services

import { ModuleNameService } from './module-name.service';

// errors

import { ModuleNameNotFoundError } from './module-name.error';

// DTOs

import {
  ModuleNameReadManyQueryDTO,
  ModuleNameCreateOneBodyDTO,
} from './dto/request.dto';

import {
  ModuleNameReadManyResponseDTO,
  ModuleNameCreateOneResponseDTO,
} from './dto/response.dto';

@ApiTags('Module Name')
@Controller({
  version: '1',
  path: 'module-name',
})
export class ModuleNameController {
  constructor(
    private readonly moduleNameService: ModuleNameService,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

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
        name: body.name,
      });

      // Emit event after successful creation
      this.rabbitMQClient.emit('moduleName.created', {
        id: result.id,
        name: result.name,
        timestamp: new Date(),
      });

      return new ModuleNameCreateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof ModuleNameNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
```

### Patterns

- **Controllers handle HTTP requests only** - no event listeners
- Use `@Inject('RABBITMQ_SERVICE')` to inject the RabbitMQ client if emitting events
- Type the injected client as `ClientProxy`
- Follow all standard HTTP controller patterns from `module.md`:
  - Use `@ApiTags()` for Swagger documentation
  - Use proper error handling with try-catch blocks
  - Return instantiated DTO classes
  - Import errors from error file
- **Emit events** after successful operations using `rabbitMQClient.emit()`
- Event emission should be fire-and-forget (don't await)
- Include timestamp and relevant data in emitted events
- Import organization follows same pattern as `module.md` with addition of `ClientProxy` import

## Handler File (`*.handler.ts`)

### Structure

```typescript
import { Controller, Inject } from '@nestjs/common';

import {
  EventPattern,
  Payload,
  Ctx,
  RmqContext,
  ClientProxy,
} from '@nestjs/microservices';

// services

import { ModuleNameService } from './module-name.service';

// errors

import { ModuleNameProcessingError } from './module-name.error';

@Controller()
export class ModuleNameHandler {
  constructor(
    private readonly moduleNameService: ModuleNameService,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

  @EventPattern('moduleName.created')
  async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      console.log('Received moduleName.created event:', data);

      // Process the message via service
      await this.moduleNameService.processCreatedEvent({
        id: data.id,
        name: data.name,
        timestamp: data.timestamp,
      });

      // Acknowledge successful processing
      channel.ack(originalMsg);

      // Optionally emit follow-up event
      this.rabbitMQClient.emit('moduleName.processed', {
        id: data.id,
        processedAt: new Date(),
      });
    } catch (error) {
      console.error('Error processing moduleName.created event:', error);

      if (error instanceof ModuleNameProcessingError) {
        // Handle known errors
        console.error('Processing error:', error.message);
      }

      // Negative acknowledge - send to DLQ
      channel.nack(originalMsg, false, false);
    }
  }

  @EventPattern('moduleName.updated')
  async handleUpdated(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      console.log('Received moduleName.updated event:', data);

      await this.moduleNameService.processUpdatedEvent(data);

      channel.ack(originalMsg);
    } catch (error) {
      console.error('Error processing moduleName.updated event:', error);
      channel.nack(originalMsg, false, false);
    }
  }
}
```

### Patterns

- **Handlers listen for events only** - no HTTP endpoints
- Use `@Controller()` decorator without arguments (no path needed)
- Class name should end with `Handler` (e.g., `UserHandler`, `OrderHandler`)
- Use `@EventPattern('event.name')` to listen for specific events
- Each event gets its own handler method
- Method parameters:
  - `@Payload() data: any` - The event payload
  - `@Ctx() context: RmqContext` - The RabbitMQ context
- Access channel and message from context:
  - `context.getChannelRef()` - Get the RabbitMQ channel
  - `context.getMessage()` - Get the original message object
- **Always use try-catch blocks** for event processing
- **Always acknowledge** messages:
  - Success: `channel.ack(originalMsg)`
  - Failure: `channel.nack(originalMsg, false, false)`
- Log all event processing (success and errors)
- Delegate business logic to service methods
- Can emit follow-up events after processing
- Can call external HTTP APIs if needed
- Keep handler methods thin - processing logic belongs in services

## Event Handling Best Practices

### Message Acknowledgment

```typescript
@EventPattern('user.created')
async handleUserCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  const channel = context.getChannelRef();
  const originalMsg = context.getMessage();

  try {
    // Process the message
    await this.userService.processNewUser(data);

    // Acknowledge successful processing
    channel.ack(originalMsg);
  } catch (error) {
    console.error('Error processing user.created event:', error);

    // Negative acknowledge - message will be requeued or sent to DLQ
    channel.nack(originalMsg, false, false);
  }
}
```

**Patterns**:
- Always wrap message processing in try-catch
- Call `ack()` only after successful processing
- Call `nack()` with appropriate parameters:
  - First `false`: Don't acknowledge multiple messages
  - Second `false`: Don't requeue (send to dead letter queue instead)
- Log errors for debugging and monitoring

### Emitting Events

```typescript
// In a service or controller
async createUser(data: CreateUserInput) {
  const user = await this.userRepository.save(data);

  // Emit event to RabbitMQ
  this.rabbitMQClient.emit('user.created', {
    userId: user.id,
    email: user.email,
    timestamp: new Date(),
  });

  return user;
}
```

**Patterns**:
- Use `emit()` for fire-and-forget events (doesn't wait for response)
- Use `send()` for request-response patterns (waits for response)
- Event names should use dot notation: `moduleName.eventName`
- Include relevant data in the event payload
- Include a timestamp for tracking

### Event Naming Conventions

- Use dot notation with camelCase segments: `user.created`, `order.updated`
- Format: `{domain}.{action}`
- Examples:
  - `user.created`
  - `user.updated`
  - `user.deleted`
  - `order.placed`
  - `payment.processed`

## Service Integration

Services work the same way as in HTTP-only modules:

```typescript
import { Injectable } from '@nestjs/common';

// Domain Types

export interface User {
  id: string;
  email: string;
  name: string;
}

// Service

@Injectable()
export class UserService {
  constructor() {}

  /**
   * Process new user event
   * @param data - User data from event
   */
  async processNewUser(data: any): Promise<void> {
    // Validate event data
    // Perform business logic
    // Update database
    // Emit follow-up events if needed
  }
}
```

**Patterns**:
- Event processing methods should be specific and focused
- Validate incoming event data
- Use domain interfaces for type safety
- Keep event handlers thin - delegate to service methods
- Services should not know about RabbitMQ - keep them transport-agnostic

## Error Handling

### Service-Level Errors

```typescript
// In service file
export class UserProcessingError extends Error {
  constructor(
    public userId: string,
    public originalError: Error,
  ) {
    super(`Failed to process user '${userId}': ${originalError.message}`);
    this.name = 'user.processingError';
  }
}
```

### Event Handler Error Handling

```typescript
@EventPattern('user.created')
async handleUserCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  const channel = context.getChannelRef();
  const originalMsg = context.getMessage();

  try {
    await this.userService.processNewUser(data);
    channel.ack(originalMsg);
  } catch (error) {
    if (error instanceof UserProcessingError) {
      console.error('User processing failed:', error.message);
      // Log to monitoring system
      // Send to dead letter queue
      channel.nack(originalMsg, false, false);
    } else {
      console.error('Unexpected error:', error);
      channel.nack(originalMsg, false, false);
    }
  }
}
```

**Patterns**:
- Use custom error classes from the error file
- Log errors with appropriate context
- Use monitoring/alerting for critical errors
- Don't requeue messages indefinitely - use dead letter queues
- Consider implementing retry logic with exponential backoff

## Configuration

### Queue Configuration Options

```typescript
ClientsModule.register([
  {
    name: 'RABBITMQ_SERVICE',
    transport: Transport.RMQ,
    options: {
      urls: [RABBITMQ_CONNECTION_URL],
      queue: 'your_queue_name',
      queueOptions: {
        durable: true,        // Queue survives broker restart
        exclusive: false,     // Queue can be accessed by other connections
        autoDelete: false,    // Queue is not deleted when last consumer unsubscribes
        deadLetterExchange: 'dlx',  // Dead letter exchange for failed messages
      },
      prefetchCount: 1,       // Number of messages to prefetch
      noAck: false,          // Require manual acknowledgment
    },
  },
]),
```

**Common Options**:
- `durable: true` - Queue persists across broker restarts (recommended for production)
- `prefetchCount: 1` - Process one message at a time (good for heavy processing)
- `noAck: false` - Require manual acknowledgment (recommended for reliability)
- `deadLetterExchange` - Route failed messages to DLQ

## Testing Event Handlers

### Creating Test Events

Create an HTTP endpoint to emit test events:

```typescript
@Get('emit-test-event')
async emitTestEvent() {
  const eventData = {
    userId: '123',
    action: 'test',
    timestamp: new Date(),
  };

  this.rabbitMQClient.emit('user.test', eventData);

  return {
    message: 'Test event emitted',
    data: eventData,
  };
}
```

## Import Organization

Organize imports in this order:
1. NestJS core modules (`@nestjs/common`)
2. NestJS microservices modules (`@nestjs/microservices`)
3. NestJS Swagger modules (`@nestjs/swagger`)
4. Third-party libraries
5. Config/constants
6. Local service imports
7. Local error imports
8. Local DTO imports

Add blank lines between import groups.

## General Principles

1. **Reliability**: Always acknowledge messages explicitly
2. **Error Handling**: Use try-catch blocks and proper error handling
3. **Separation of Concerns**: Keep event handlers thin, business logic in services
4. **Type Safety**: Use TypeScript interfaces for event payloads
5. **Logging**: Log all event processing for debugging and monitoring
6. **Idempotency**: Design event handlers to be idempotent (safe to process multiple times)
7. **Dead Letter Queues**: Configure DLQs for failed message handling
8. **Monitoring**: Monitor queue depths, processing times, and error rates

## Naming Conventions

### File Names
- **Controller**: `module-name.controller.ts` (HTTP endpoints)
- **Handler**: `module-name.handler.ts` (Event listeners)

### Class Names
- **Controller**: `ModuleNameController` (e.g., `UserController`, `OrderController`)
- **Handler**: `ModuleNameHandler` (e.g., `UserHandler`, `OrderHandler`)

### Event Names
- Use dot notation: `moduleName.eventName`
- Format: `{domain}.{action}`
- Examples: `user.created`, `order.placed`, `payment.processed`

### Handler Method Names
- Prefix with `handle`: `handleCreated()`, `handleUpdated()`, `handleDeleted()`
- Use descriptive names: `handleOrderPlaced()`, `handlePaymentProcessed()`

## Anti-Patterns to Avoid

1. **Don't mix HTTP and events** - Controllers handle HTTP only, handlers handle events only
2. Don't forget to acknowledge or nack messages (causes memory leaks)
3. Don't use `noAck: true` in production (messages can be lost)
4. Don't process messages synchronously if they're slow (blocks the queue)
5. Don't requeue failed messages indefinitely (use DLQ)
6. Don't put business logic in event handlers (use services)
7. Don't expose RabbitMQ details in service layer (keep transport-agnostic)
8. Don't skip error logging
9. Don't forget to validate event data
10. Don't emit events without timestamps
11. Don't use generic event names (be specific: `user.created`, not `created`)
12. **Don't put `@EventPattern()` in controller files** - use handler files
13. **Don't put HTTP endpoints in handler files** - use controller files

## Complete Example

See the `testing` module for a complete working example of RabbitMQ integration with both HTTP endpoints and event listeners.

### Module Setup

1. Configure RabbitMQ client in module with `ClientsModule.register()`
2. Create controller file for HTTP endpoints
3. Create handler file for event listeners
4. Register both in the module's `controllers` array
5. Inject RabbitMQ client where needed (controllers and handlers)
6. Implement event patterns with proper acknowledgment

### Workflow Example

**Creating a User (HTTP → Event)**:

1. Client sends POST request to `UserController.createOne()`
2. Controller calls `userService.createOne()`
3. Service creates user in database and returns domain object
4. Controller emits `user.created` event via `rabbitMQClient.emit()`
5. `UserHandler.handleCreated()` receives event
6. Handler calls `userService.processCreatedEvent()`
7. Handler acknowledges message with `channel.ack()`

### Event Flow

1. **Emitting** (from controller or handler):
   - Controller/Handler → `rabbitMQClient.emit()` → RabbitMQ Queue

2. **Receiving** (in handler):
   - RabbitMQ Queue → `@EventPattern()` → Handler Method → Service

3. **Acknowledgment** (in handler):
   - Success: Service completes → `channel.ack()`
   - Failure: Error caught → `channel.nack()`

### File Responsibilities

| File | Responsibility | Can Emit Events | Can Listen to Events | Can Handle HTTP |
|------|---------------|-----------------|---------------------|-----------------|
| `*.controller.ts` | HTTP endpoints | ✅ Yes | ❌ No | ✅ Yes |
| `*.handler.ts` | Event listeners | ✅ Yes | ✅ Yes | ❌ No |
| `*.service.ts` | Business logic | ❌ No* | ❌ No | ❌ No |

*Services should not directly emit events - they should return data to controllers/handlers which then emit events

## Related Documentation

- For HTTP endpoint patterns, see `module.md`
- For entity patterns, see `entity.md`
- For error handling, see the error file patterns in `module.md`
