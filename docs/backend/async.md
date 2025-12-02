# Asynchronous Message Handling with RabbitMQ

Event-driven communication using RabbitMQ. Controllers emit events, handlers listen to events, and everything goes through queues for reliable async processing.

## Core Principles

**Separate HTTP from Events**
Controllers handle HTTP requests only. Handlers listen to RabbitMQ events only. Never mix them in the same file.

**Always acknowledge messages**
Every message must be explicitly acknowledged (`ack`) or rejected (`nack`). Without this, messages pile up in memory and crash your app.

**Keep handlers thin**
Handlers should just receive events and delegate to services. Business logic belongs in services, not handlers.

**Use try-catch everywhere**
Event processing can fail silently if you don't catch errors. Always wrap in try-catch and log failures.

## File Structure

```
module-name/
├── module-name.controller.ts    # HTTP endpoints (can emit events)
├── module-name.handler.ts       # Event listeners (can emit events)
├── module-name.service.ts       # Business logic
└── module-name.module.ts        # RabbitMQ setup
```

## Module Setup

Register RabbitMQ client in your module. Both controllers and handlers go in the `controllers` array (not `providers`).

```typescript
import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'RABBITMQ_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_CONNECTION_URL],
          queue: 'your_queue_name',
          queueOptions: { durable: false },
        },
      },
    ]),
  ],
  controllers: [ExampleController, ExampleHandler],  // Both go here!
  providers: [ExampleService],
})
export class ExampleModule {}
```

## Controller (HTTP → Events)

Controllers handle HTTP requests and can emit events after operations complete.

```typescript
import { Controller, Post, Body, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

@Controller({ version: '1', path: 'users' })
export class UserController {
  constructor(
    private readonly userService: UserService,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

  @Post()
  async createOne(@Body() body: CreateUserBodyDTO) {
    const user = await this.userService.createOne(body);

    // Emit event after successful creation (fire-and-forget)
    this.rabbitMQClient.emit('user.created', {
      userId: user.id,
      email: user.email,
      timestamp: new Date(),
    });

    return new CreateUserResponseDTO({ result: user });
  }
}
```

## Handler (Events → Processing)

Handlers listen for events and process them. Always acknowledge or reject messages explicitly.

```typescript
import { Controller, Inject } from '@nestjs/common';
import { EventPattern, Payload, Ctx, RmqContext, ClientProxy } from '@nestjs/microservices';

@Controller()  // No path needed
export class UserHandler {
  constructor(
    private readonly userService: UserService,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

  @EventPattern('user.created')
  async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      console.log('Processing user.created event:', data);

      // Delegate to service
      await this.userService.processCreatedEvent(data);

      // Acknowledge successful processing
      channel.ack(originalMsg);

      // Optionally emit follow-up event
      this.rabbitMQClient.emit('user.processed', {
        userId: data.userId,
        processedAt: new Date(),
      });
    } catch (error) {
      console.error('Error processing user.created:', error);

      // Reject message - goes to dead letter queue
      channel.nack(originalMsg, false, false);
    }
  }
}
```

## Message Acknowledgment

Critical: every message must be acknowledged or rejected.

```typescript
try {
  await this.service.processEvent(data);
  channel.ack(originalMsg);  // Success: remove from queue
} catch (error) {
  channel.nack(originalMsg, false, false);  // Failure: send to DLQ
  // First false: don't ack multiple messages
  // Second false: don't requeue (send to dead letter queue)
}
```

## Event Naming

Use dot notation with format `{domain}.{action}`:
- `user.created`
- `order.placed`
- `payment.processed`

Always include a timestamp in event payloads.

## Anti-Patterns

**❌ Don't mix HTTP and events in the same file**
Controllers for HTTP only. Handlers for events only.
```typescript
// Bad - mixing concerns
@Controller('users')
export class UserController {
  @Get()  // HTTP endpoint
  async getUsers() { }

  @EventPattern('user.created')  // Event listener - WRONG!
  async handleCreated() { }
}

// Good - separate files
// user.controller.ts - HTTP only
// user.handler.ts - Events only
```

**❌ Don't forget to acknowledge messages**
Without `ack` or `nack`, messages stay in memory and crash the app.
```typescript
// Bad - no acknowledgment
@EventPattern('user.created')
async handleCreated(@Payload() data: any) {
  await this.service.process(data);  // Message never acknowledged!
}

// Good - always acknowledge
@EventPattern('user.created')
async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  const channel = context.getChannelRef();
  const originalMsg = context.getMessage();

  try {
    await this.service.process(data);
    channel.ack(originalMsg);
  } catch (error) {
    channel.nack(originalMsg, false, false);
  }
}
```

**❌ Don't skip try-catch blocks**
Unhandled errors will crash your handler and messages will never be acknowledged.
```typescript
// Bad - no error handling
@EventPattern('user.created')
async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  await this.service.process(data);  // What if this throws?
  channel.ack(originalMsg);  // Never reached if error thrown!
}

// Good - always wrap in try-catch
@EventPattern('user.created')
async handleCreated(@Payload() data: any, @Ctx() context: RmqContext) {
  try {
    await this.service.process(data);
    channel.ack(originalMsg);
  } catch (error) {
    console.error('Processing failed:', error);
    channel.nack(originalMsg, false, false);
  }
}
```

**❌ Don't put business logic in handlers**
Handlers should be thin - delegate to services.
```typescript
// Bad - business logic in handler
@EventPattern('user.created')
async handleCreated(@Payload() data: any) {
  // Complex validation, database queries, transformations...
  // This all belongs in a service!
}

// Good - delegate to service
@EventPattern('user.created')
async handleCreated(@Payload() data: any) {
  await this.userService.processCreatedEvent(data);
}
```

**❌ Don't emit events from services**
Services should be transport-agnostic. Emit from controllers/handlers.
```typescript
// Bad - service knows about RabbitMQ
@Injectable()
export class UserService {
  constructor(
    @Inject('RABBITMQ_SERVICE') private rabbitMQClient: ClientProxy
  ) {}

  async createUser(data) {
    const user = await this.repository.save(data);
    this.rabbitMQClient.emit('user.created', user);  // WRONG!
  }
}

// Good - controller emits after service returns
@Controller('users')
export class UserController {
  async createOne(@Body() body) {
    const user = await this.userService.createOne(body);  // Service just returns data
    this.rabbitMQClient.emit('user.created', user);  // Controller emits
  }
}
```

**Other common mistakes:**
- ❌ Using `noAck: true` in production (messages can be lost)
- ❌ Requeuing failed messages indefinitely (use dead letter queues)
- ❌ Forgetting to include timestamps in events
- ❌ Using generic event names (`created` instead of `user.created`)
- ❌ Registering handlers in `providers` array (they go in `controllers`)
