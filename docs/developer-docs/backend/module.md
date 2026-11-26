# Module Standards

Modules organize related components together. Each module groups its controllers, services, and other providers into a cohesive unit.

## File Structure

Most modules under `backend/src/v1/` follow this structure:

```
module-name/
├── commands/                    (optional - CLI commands, see cli/writing-commands.md)
│   └── module-name-action.ts
├── dto/
│   ├── request.dto.ts
│   └── response.dto.ts
├── entities/                    (if using database)
│   └── module-name.entity.ts
├── module-name.controller.ts
├── module-name.service.ts
├── module-name.error.ts
├── module-name.log.ts
└── module-name.module.ts
```

Some modules add more files next to these when they need them: a `module-name.constants.ts` (for example `oauth-access-token.constants.ts`), a helper such as `api-key.hash.ts`, a second controller (`search-query.controller.ts` next to `search.controller.ts`), a subfolder of related services (`search/chunking/`), or a `README.md`.

## Basic Module

Modules import dependencies, declare controllers, and provide services. This is `backend/src/v1/api-key/api-key.module.ts`:

```typescript
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { ApiKeyEntity } from './entities/api-key.entity';

import { ApiKeyController } from './api-key.controller';

import { ApiKeyService } from './api-key.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKeyEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [ApiKeyController],
  providers: [ApiKeyService],
  exports: [ApiKeyService],
})
export class ApiKeyModule {}
```

Any module whose controller uses `@UseGuards(AuthorizationGuard)` imports `AuthorizationModule`, usually wrapped in `forwardRef()` because `AuthorizationModule` imports `UserModule` and many modules are imported back into others.

### Guard Dependencies Come From `@Global` Modules

NestJS creates `AuthorizationGuard` separately in each module that uses it, so everything the guard injects must be resolvable in every one of those modules. The guard's `UserService` comes through `AuthorizationModule`, and its `ApiKeyAuthService` comes from the `@Global` `ApiKeyAuthModule` (`backend/src/v1/api-key/api-key-auth.module.ts`). If you add a dependency to the guard, provide it from a `@Global` module. Re-exporting `TypeOrmModule.forFeature([...])` from `AuthorizationModule` does not make the repository available in the consuming modules, and the app fails to boot.

## Naming Conventions

**Files**: kebab-case (lowercase with hyphens)
- `user.module.ts`
- `user.controller.ts`
- `user.service.ts`

**Classes**: PascalCase with suffix
- `UserModule`
- `UserController`
- `UserService`

**Operations**: dot notation
- `user.readMany`
- `user.readOne`

## Common Patterns

**Circular dependencies**: Use `forwardRef()` when two modules depend on each other.

```typescript
import { Module, forwardRef } from '@nestjs/common';

@Module({
  imports: [
    forwardRef(() => OtherModule),
  ],
})
export class UserModule {}
```

**Global modules**: Mark modules as global to make their exports available everywhere. The shared infrastructure modules in `backend/src/common/` are global (`LoggerModule`, `ContextModule`, `TracingModule`, `MetricsModule`, `RedisModule`, `OpenSearchModule`, `CredentialModule`, `IntegrationLoaderModule`, `HealthModule`), as is `ApiKeyAuthModule`. This is `backend/src/common/logger/logger.module.ts`:

```typescript
import { Module, Global } from '@nestjs/common';
import { CustomLoggerService } from './logger.service';
import { ContextModule } from '../context/context.module';

@Global()
@Module({
  imports: [ContextModule],
  providers: [CustomLoggerService],
  exports: [CustomLoggerService],
})
export class LoggerModule {}
```

**Database entities**: Register entities with TypeORM using `forFeature()`. A module can register entities owned by another module when it reads them directly, as `SearchModule` does (`backend/src/v1/search/search.module.ts`):

```typescript
@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity, SearchQueryEntity]),
    forwardRef(() => AuthorizationModule),
    // ...
  ],
})
export class SearchModule {}
```

**Background work**: there are no message-queue handlers registered as controllers. Background tasks run on Hatchet, from the polling and worker modules in `backend/src/integration/_polling/` and the embedding reindex queue in `backend/src/v1/user-integration-embedding-config/`.

## Anti-Patterns

**Don't forget to export services**
If other modules need your service, add it to `exports`.

```typescript
// Bad - other modules can't use UserService
@Module({
  providers: [UserService],
})

// Good - UserService available to other modules
@Module({
  providers: [UserService],
  exports: [UserService],
})
```

**Don't create circular dependencies without forwardRef**
Use `forwardRef()` for circular imports.

```typescript
// Bad - circular dependency
@Module({
  imports: [OtherModule],  // OtherModule also imports UserModule
})

// Good - use forwardRef
@Module({
  imports: [forwardRef(() => OtherModule)],
})
```

**Other common mistakes:**
- Not importing TypeOrmModule.forFeature() for entities
- Forgetting to register controllers in the module
- Forgetting to import `AuthorizationModule` in a module whose controller uses `AuthorizationGuard`
- Not using @Global() for shared utilities (logger, config, etc.)
