# Service Standards

Services contain all business logic, data access, and domain operations. They're independent of HTTP (no HTTP exceptions), return domain objects (not entities), and communicate errors through custom error classes.

## Core Principles

**Services contain business logic**
All validation, transformation, database access, and domain rules live in services. Controllers orchestrate.

**Return domain interfaces, not entities**
Convert database entities to plain objects before returning. Services should not leak ORM details.

**Throw custom errors**
Don't throw HTTP exceptions. Throw custom domain errors that controllers convert to HTTP responses.

**Scope every query to the caller**
Services that serve user data take a `userId` (or `user`) from the controller and filter on it. There is no separate permission layer yet.

**Use query builders for filtering**
Extend `BaseReadManyInput` for list queries and use `applyBaseReadManyFilters()` plus custom `andWhere()` calls for filters.

**Log with context**
Inject `CustomLoggerService` and `ContextService`, and log each operation with a message from the module's `*.log.ts` file and a context object that includes `this.contextService.getLoggingContext()`.

## Basic Structure

Services define domain interfaces, accept clean input objects, and return domain objects. This is an excerpt of `backend/src/v1/api-key/api-key.service.ts`:

```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { ApiKeyEntity } from './entities/api-key.entity';

import { ApiKeyNotFoundError } from './api-key.error';

import { apiKeyLogs } from './api-key.log';

// Domain types

export interface ApiKey {
  id: string;
  userId: string;
  name: string | null;
  maskedKey: string;
  createdAt: Date;
  updatedAt: Date;
  key?: string;
}

export interface ApiKeyReadManyInput extends BaseReadManyInput {
  userId: string;
}

@Injectable()
export class ApiKeyService {
  constructor(
    @InjectRepository(ApiKeyEntity)
    private readonly apiKeyRepository: Repository<ApiKeyEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toApiKey(
    entity: ApiKeyEntity,
    options?: { rawKey?: string },
  ): ApiKey {
    const domainObject: ApiKey = {
      id: entity.id,
      userId: entity.userId,
      name: entity.name,
      maskedKey: `########-####-####-####-${entity.lastSegment}`,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.rawKey) {
      domainObject.key = options.rawKey;
    }

    return domainObject;
  }

  async readMany(
    values: ApiKeyReadManyInput,
  ): Promise<{ total: number; results: ApiKey[] }> {
    const context = {
      module: 'ApiKeyService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      apiKeyLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb = this.apiKeyRepository.createQueryBuilder('api_key');
    qb.where('api_key.user_id = :userId', { userId: values.userId });
    applyBaseReadManyFilters(qb, values);
    qb.orderBy('api_key.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      apiKeyLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toApiKey(entity)),
    };
  }

  async readOne(userId: string, id: string): Promise<ApiKey> {
    const entity = await this.findOwned(userId, id);
    return this.toApiKey(entity);
  }

  private async findOwned(userId: string, id: string): Promise<ApiKeyEntity> {
    const entity = await this.apiKeyRepository.findOne({
      where: { id, userId },
    });

    if (!entity) {
      this.logger.errorWithContext(
        apiKeyLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'ApiKeyService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new ApiKeyNotFoundError(id);
    }

    return entity;
  }
}
```

Input shapes vary between modules. Some methods take one input object (`createOne(values)`, `updateOne(values)`), and some take positional arguments (`readOne(userId, id)`, `deleteOne(userId, id)`). Follow the pattern already used in the module you're changing.

### Sorting

When a list endpoint supports `sortKey`/`sortValue`, the value arrives as `1` (ascending) or `-1` (descending), because the `@ToSort()` transform on `BaseReadManyQueryDTO` converts it before the service sees it. `sortValue` is typed `string | number` on `BaseReadManyInput` so services can also be called directly with a string. `UserIntegrationContentService.readMany` handles both:

```typescript
const order =
  values.sortValue === 'asc' || values.sortValue === 1 ? 'ASC' : 'DESC';
```

Map `sortKey` to a known column instead of interpolating it into the query.

### Log Messages

Each module defines its log messages once, in `module-name.log.ts`, with `createLogs` (`backend/src/common/logger/create-logs.helper.ts`). `$UPPER_SNAKE` placeholders are filled by `.replace({ camelCase: value })`:

```typescript
export const apiKeyLogs = createLogs('apiKeyLogs', {
  readManyStarting: 'API key list retrieval initiated for userId: $USER_ID',
  readManyComplete: 'API key list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'API key not found for id: $ID',
});
```

See [Logging Standards](../observability/log.md) for the logger itself.

## Entity to Domain Conversion

Always convert entities to plain objects. Services should not expose ORM details or stored secrets. `ApiKeyEntity` stores `keyHash`, and `toApiKey()` above leaves it out and returns a masked key instead.

## Error Handling

Throw custom errors that describe domain problems. Controllers convert these to HTTP exceptions. Errors live in `module-name.error.ts`, and `name` uses `resource.problem` dot notation:

```typescript
export class ApiKeyNotFoundError extends Error {
  constructor(public id: string) {
    super(`API key with id '${id}' not found`);
    this.name = 'apiKey.notFound';
  }
}
```

The controller catches it:

```typescript
try {
  const result = await this.apiKeyService.readOne(req.user.id, id);
  return new ApiKeyReadOneResponseDTO({ result });
} catch (error) {
  if (error instanceof ApiKeyNotFoundError) {
    throw new NotFoundException(error.message);
  }
  throw error;
}
```

## Anti-Patterns

**Don't throw HTTP exceptions**
Services should be independent of HTTP. Throw domain errors.
```typescript
// Bad - HTTP exception in service
if (!entity) {
  throw new NotFoundException('API key not found');  // WRONG!
}

// Good - domain error
if (!entity) {
  throw new ApiKeyNotFoundError(id);  // Controller handles HTTP
}
```

**Don't return entities**
Convert to domain objects to hide ORM details.
```typescript
// Bad - returns entity, including keyHash
async readOne(userId: string, id: string): Promise<ApiKeyEntity> {
  return await this.findOwned(userId, id);
}

// Good - returns domain object
async readOne(userId: string, id: string): Promise<ApiKey> {
  const entity = await this.findOwned(userId, id);
  return this.toApiKey(entity);
}
```

**Don't skip the caller check**
Look rows up by both `id` and `userId` (as `findOwned` does), so one user can't read another user's row by guessing its id.

**Don't put business logic in controllers**
Services own business logic. Controllers orchestrate. See [Controller Standards](./controller.md).

**Don't use raw SQL strings when TypeORM can express the query**
Use the repository or a query builder with bound parameters (`:userId`), not hand-built SQL with string interpolation.

**Other common mistakes:**
- Not defining domain interfaces at top of service file
- Not converting entities to domain objects
- Not using private methods for entity conversion
- Not extending `BaseReadManyInput` for list query inputs
- Not using `applyBaseReadManyFilters()` in `readMany` methods that accept the base filters
- Logging inline strings instead of messages from the module's `*.log.ts`
