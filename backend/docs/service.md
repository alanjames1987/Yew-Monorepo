# NestJS Service Standards

Services contain all business logic, data access, and domain operations. They're independent of HTTP (no HTTP exceptions), return domain objects (not entities), and communicate errors through custom error classes.

## Core Principles

**Services contain business logic**
All validation, transformation, database access, and domain rules live in services. Controllers just orchestrate.

**Return domain interfaces, not entities**
Convert database entities to plain objects before returning. Services should not leak ORM details.

**Use ContextService for request context**
No need to pass requestId, userId, traceId, spanId as parameters. Get them from ContextService.

**Throw custom errors**
Don't throw HTTP exceptions. Throw custom domain errors that controllers convert to HTTP responses.

## Basic Structure

Services define domain interfaces, accept clean input objects, and return domain objects.

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

// Domain interface (what the service returns)
export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

// Input/Output interfaces
export interface UserReadManyInput {
  filter?: { status?: string; q?: string };
  skip?: number;
  limit?: number;
}

export interface UserReadManyOutput {
  total: number;
  results: User[];
}

export interface UserReadOneInput {
  id: string;
}

@Injectable()
export class UserService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  // Convert entity to domain object
  private toUser(entity: UserEntity): User {
    return {
      id: entity.id,
      name: entity.name,
      email: entity.email,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  async readMany(values: UserReadManyInput): Promise<UserReadManyOutput> {
    // Get context from ContextService
    const context = {
      module: 'UserService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext('Starting readMany', context);

    try {
      const entities = await this.userRepository.find({
        where: values.filter,
        skip: values.skip,
        take: values.limit,
      });

      const results = entities.map(e => this.toUser(e));

      this.logger.logWithContext('Completed readMany', {
        ...context,
        total: results.length,
      });

      return { total: results.length, results };
    } catch (error) {
      this.logger.errorWithContext(
        'Error in readMany',
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  async readOne(values: UserReadOneInput): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext('Starting readOne', context);

    try {
      const entity = await this.userRepository.findOne({
        where: { id: values.id },
      });

      if (!entity) {
        this.logger.errorWithContext(`User not found: ${values.id}`, '', context);
        throw new UserNotFoundError(values.id);
      }

      this.logger.logWithContext('Completed readOne', context);

      return this.toUser(entity);
    } catch (error) {
      // Don't log custom errors twice
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext('Error in readOne', error.stack || '', context);
      }
      throw error;
    }
  }
}
```

## Entity to Domain Conversion

Always convert entities to plain objects. Services should not expose ORM details.

```typescript
// Entity from database
class UserEntity {
  id: string;
  name: string;
  email: string;
  password: string;  // Sensitive field
  createdAt: Date;
  updatedAt: Date;
}

// Domain object (what service returns)
interface User {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
  // Note: password excluded
}

// Conversion method
private toUser(entity: UserEntity): User {
  return {
    id: entity.id,
    name: entity.name,
    email: entity.email,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}
```

## Error Handling

Throw custom errors that describe domain problems. Controllers convert these to HTTP exceptions.

```typescript
// Define custom errors in module-name.error.ts
export class UserNotFoundError extends Error {
  constructor(public userId: string) {
    super(`User not found: ${userId}`);
    this.name = 'user.notFound';
  }
}

export class DuplicateEmailError extends Error {
  constructor(public email: string) {
    super(`Email already exists: ${email}`);
    this.name = 'user.duplicateEmail';
  }
}

// Throw in service
async createUser(values: UserCreateInput): Promise<User> {
  const existing = await this.repository.findOne({ where: { email: values.email } });

  if (existing) {
    throw new DuplicateEmailError(values.email);
  }

  const user = await this.repository.save(values);
  return this.toUser(user);
}

// Controller catches and converts
try {
  const result = await this.userService.createUser(body);
  return new UserResponseDTO({ result });
} catch (error) {
  if (error instanceof DuplicateEmailError) {
    throw new BadRequestException(error.message);
  }
  throw error;
}
```

## Logging Pattern

Every service method should log start, completion, and errors with context.

```typescript
async someMethod(values: Input): Promise<Output> {
  // 1. Build context
  const context = {
    module: 'UserService',
    method: 'someMethod',
    ...this.contextService.getLoggingContext(),
    ...values,  // Include input params
  };

  // 2. Log start
  this.logger.logWithContext('Starting someMethod', context);

  try {
    // 3. Do work
    const result = await this.doWork(values);

    // 4. Log completion
    this.logger.logWithContext('Completed someMethod', {
      ...context,
      resultCount: result.length,
    });

    return result;
  } catch (error) {
    // 5. Log error (skip if custom error already logged)
    if (!(error instanceof KnownError)) {
      this.logger.errorWithContext(
        'Error in someMethod',
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
    throw error;
  }
}
```

## Anti-Patterns

**❌ Don't throw HTTP exceptions**
Services should be independent of HTTP. Throw domain errors.
```typescript
// Bad - HTTP exception in service
async readOne(id: string) {
  const user = await this.repository.findOne({ where: { id } });
  if (!user) {
    throw new NotFoundException('User not found');  // WRONG!
  }
  return user;
}

// Good - domain error
async readOne(id: string) {
  const user = await this.repository.findOne({ where: { id } });
  if (!user) {
    throw new UserNotFoundError(id);  // Controller handles HTTP
  }
  return this.toUser(user);
}
```

**❌ Don't return entities**
Convert to domain objects to hide ORM details.
```typescript
// Bad - returns entity
async readOne(id: string): Promise<UserEntity> {
  return await this.repository.findOne({ where: { id } });
}

// Good - returns domain object
async readOne(id: string): Promise<User> {
  const entity = await this.repository.findOne({ where: { id } });
  return this.toUser(entity);
}
```

**❌ Don't skip error logging**
Always log unexpected errors. Skip logging for known domain errors.
```typescript
// Bad - no error logging
try {
  return await this.doWork();
} catch (error) {
  throw error;  // Error disappears into logs!
}

// Good - logs unknown errors
try {
  return await this.doWork();
} catch (error) {
  if (!(error instanceof KnownError)) {
    this.logger.errorWithContext('Error in method', error.stack, context);
  }
  throw error;
}
```

**❌ Don't put business logic in controllers**
Services own business logic. Controllers just orchestrate.
```typescript
// Bad - logic in controller
@Post()
async createUser(@Body() body: CreateUserDTO) {
  const exists = await this.userService.findByEmail(body.email);
  if (exists) {
    throw new BadRequestException('Email exists');
  }

  const user = await this.userService.create({
    ...body,
    email: body.email.toLowerCase(),
  });

  return new UserResponseDTO({ result: user });
}

// Good - logic in service
@Post()
async createUser(@Body() body: CreateUserDTO) {
  try {
    const result = await this.userService.createUser(body);
    return new UserResponseDTO({ result });
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
```

**❌ Don't mix repository and service responsibilities**
Services orchestrate, repositories handle database access.
```typescript
// Bad - SQL in service
async findUsers(email: string) {
  const query = 'SELECT * FROM users WHERE email = $1';
  const result = await this.database.query(query, [email]);
  return result.rows;
}

// Good - delegate to repository
async findUsers(email: string) {
  return await this.userRepository.find({ where: { email } });
}
```

**❌ Don't pass context parameters**
Use ContextService instead of passing requestId, userId, etc.
```typescript
// Bad - passing context as parameters
interface UserReadInput {
  requestId: string;
  userId: string;
  traceId: string;
  spanId: string;
  id: string;  // Actual parameter buried in context
}

// Good - get from ContextService
interface UserReadInput {
  id: string;  // Only business parameters
}

async readOne(values: UserReadInput) {
  const context = {
    module: 'UserService',
    method: 'readOne',
    ...this.contextService.getLoggingContext(),  // Get context here
    id: values.id,
  };
}
```

**Other common mistakes:**
- ❌ Not defining domain interfaces at top of service file
- ❌ Forgetting to inject ContextService
- ❌ Not converting entities to domain objects
- ❌ Logging errors twice (once in service, once in caller)
- ❌ Not using private methods for entity conversion
