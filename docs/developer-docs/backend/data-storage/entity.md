# TypeORM Entity Standards

Entities are your database table definitions. They map TypeScript classes to PostgreSQL tables and define how data is stored, validated, and retrieved.

## Core Principles

**Use camelCase in code, snake_case in database**
We use `SnakeNamingStrategy` which automatically converts camelCase properties to snake_case columns. Write `createdAt` in code, it becomes `created_at` in the database.

**Every column needs a `default` OR is required**
There's no middle ground. Either provide a sensible default value, make the column nullable, or make the field required (the caller must provide it).

**Optional fields are nullable and typed `Type | null`**
Use `nullable: true` and type the property as `Type | null`. Postgres stores `NULL` when no value is given, so entities in this codebase don't add `default: null`.

**Let TypeORM catch errors**
Don't use optional chaining (`?.`) or fallbacks in transformers. Let the type system and validators catch missing required values instead of masking bugs.

**Add comments to describe fields**
Add a comment above a property when its purpose isn't obvious from the name, especially for complex or domain-specific fields. Keep comments concise and focused on what the field stores.

**Schema changes need a migration**
`synchronize` is `false` everywhere, so an entity change does nothing to the database until a migration runs. See [Migrations](#migrations).

## Basic Structure

Every entity follows this pattern: UUID primary key, business columns, and timestamp tracking. The `@Entity` decorator takes the table name (always singular snake_case), and indexes are defined at the class level. This is `backend/src/v1/api-key/entities/api-key.entity.ts`:

```typescript
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

@Entity('api_key')
@Index(['userId'])
export class ApiKeyEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public userId: string;

  // SHA-256 hex digest of the raw key (64 chars). Unique + indexed so auth can
  // resolve a presented key in one lookup. The raw key is never stored.
  @Column({ type: 'varchar', length: 64, unique: true })
  @Index()
  public keyHash: string;

  // The last segment of the UUID (the final hyphen-delimited group), kept for a
  // masked display like `########-####-####-####-fa68b1952fbe`.
  @Column({ type: 'varchar', length: 64 })
  public lastSegment: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
```

Always pass `{ type: 'timestamptz' }` to the timestamp columns, as every entity under `backend/src/v1/` does, so stored times keep their time zone.

## Common Column Patterns

These cover most use cases you'll encounter. The key difference is whether a field is required (no default), has a default, or is nullable.

```typescript
// Required field - the caller must provide this
@Column({ type: 'uuid' })
public userId: string;

// Optional with default - empty string if not provided (UserEntity.name)
@Column({ type: 'varchar', length: 255, default: '' })
public name: string;

// Optional nullable - null if not provided (ApiKeyEntity.name)
@Column({ type: 'varchar', length: 255, nullable: true })
public name: string | null;

// Sensitive data - never returned in queries (UserEntity.password)
@Column({ type: 'text', select: false })
public password: string;

// JSON field with a default (UserIntegrationEntity.syncState)
@Column({ type: 'jsonb', default: {} })
public syncState: Record<string, any>;

// Enum field - constrained to specific values (UserIntegrationEntity.syncStatus)
@Column({
  type: 'enum',
  enum: UserIntegrationSyncStatus,
  default: UserIntegrationSyncStatus.ACTIVE,
})
public syncStatus: UserIntegrationSyncStatus;

// Integer with default (UserIntegrationEntity.pollIntervalMinutes)
@Column({ type: 'int', default: 15 })
public pollIntervalMinutes: number;
```

A column transformer normalizes a value before it's saved. `UserEntity.email` (`backend/src/v1/user/entities/user.entity.ts`) strips whitespace and lowercases:

```typescript
@Column({
  type: 'varchar',
  length: 255,
  unique: true,
  transformer: {
    to: (value: string) => {
      return value?.replace(/[\t\s]+/g, '').toLowerCase() || '';
    },
    from: (value: string) => value,
  },
})
@IsEmail()
public email: string;
```

This transformer uses `?.` and `|| ''`, which the Anti-Patterns section below says not to do. Don't copy that part into new transformers.

## Lifecycle Hooks

Hooks let you run logic before/after database operations. The common use case is hashing passwords. The guard clause prevents rehashing an already-hashed password. This is from `UserEntity`:

```typescript
import * as argon2 from 'argon2';

@BeforeInsert()
@BeforeUpdate()
async hashPassword() {
  // Only hash if password was modified
  if (this.password && !this.password.startsWith('$argon2')) {
    this.password = await argon2.hash(this.password);
  }
}
```

## Helper Methods

Add methods to your entity for common operations. `UserEntity` has password verification and JSON serialization:

```typescript
async verifyPassword(plainPassword: string): Promise<boolean> {
  try {
    return await argon2.verify(this.password, plainPassword);
  } catch {
    return false;
  }
}

toJSON() {
  const { password, ...result } = this;
  return result;
}
```

## Soft Deletes

Soft deletes mark records as deleted without removing them from the database. TypeORM excludes soft-deleted rows from `find`/`findOne` and query builders automatically. Critical: unique indexes must include the `where` clause to allow reusing emails/usernames after soft delete.

**Important:** Raw SQL in the `where` clause uses actual database column names (snake_case), not property names (camelCase).

```typescript
@Entity('user')
@Index(['email'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class UserEntity {
  // ...

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
```

Use `repository.softRemove(entity)` to delete (as `ApiKeyService.deleteOne` does).

## Relations

Define relationships between entities. Always include the foreign key column explicitly for many-to-one relationships. This is from `backend/src/v1/user-session/entities/user-session.entity.ts`:

```typescript
@Column({ type: 'uuid' })
public userId: string;  // Foreign key (becomes user_id in DB)

// Relations
@ManyToOne(() => UserEntity)
@JoinColumn({ name: 'user_id' })  // Explicit column name
user: UserEntity;
```

Relations exist for foreign keys and the occasional internal read. APIs return the foreign key id, not the related object (see [Permissions](../permissions.md), "no cross-resource joins").

## Denormalizing Ancestor Ids

A child entity carries a foreign key column for every ancestor, not only its immediate parent (see the style guide's "Cascade Foreign Keys"). `user_integration_embedding_config` belongs to a `user_integration`, which belongs to a `user`, so the join table stores `userId` as well as `userIntegrationId`. Ownership-scoped queries filter on `userId` directly instead of joining back through `user_integration`.

```typescript
@Entity('user_integration_embedding_config')
@Index(['userId'])
@Index(['userIntegrationId'])
@Index(['embeddingConfigId'])
@Index(['userIntegrationId', 'embeddingConfigId'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class UserIntegrationEmbeddingConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // Denormalized from the owning user_integration
  @Column({ type: 'uuid' })
  public userId: string;

  @Column({ type: 'uuid' })
  public userIntegrationId: string;

  @Column({ type: 'uuid' })
  public embeddingConfigId: string;

  // ... timestamps, relations
}
```

The service that creates the row fetches the parent anyway, to check that it belongs to the caller, so `userId` comes from that same fetch, not from a separately-trusted value on the request (`UserIntegrationEmbeddingConfigService.createOne`):

```typescript
const userIntegration = await this.userIntegrationService.readOne({
  user: { id: values.userId },
  id: values.userIntegrationId,
});
await this.embeddingConfigService.readOne(
  values.userId,
  values.embeddingConfigId,
);

const entity = this.repository.create({
  userId: userIntegration.userId,
  userIntegrationId: values.userIntegrationId,
  embeddingConfigId: values.embeddingConfigId,
});
```

Because each parent already carries its own ancestor ids, a child only ever needs to look at its *immediate* parent to inherit the whole ancestor chain.

**Batch writes look up the parent once, not once per row.** If many rows share one parent (for example every item saved from a single sync job), fetch the parent before the loop. `backend/src/integration/_polling/polling.service.ts` follows this pattern.

## Migrations

`synchronize: false` is set in `backend/src/app.module.ts`, `backend/src/cli/cli.module.ts`, and `backend/src/config/typeorm.config.ts`, so schema changes go through migrations:

- **Postgres** migrations live in `backend/src/migrations/pg/`, one class per file implementing `MigrationInterface` with `up` and `down`. Generate one from your entity changes with `pnpm run migration-pg:generate`, or create an empty one with `pnpm run migration-pg:create`. Run them with `pnpm run migration-pg:run` (and `migration-pg:revert`, `migration-pg:show`). Production uses the `:prod` variants against `dist/`.
- **OpenSearch** index mappings have their own migrations in `backend/src/migrations/opensearch/`, run with `pnpm run migration-opensearch:run` (plus `revert`, `show`, `create`, and `:prod` variants).

Add a comment at the top of a migration explaining why the change is needed, as the existing migrations do.

## Anti-Patterns

Common mistakes to avoid. These will save you hours of debugging.

**Don't use optional chaining for required fields**
Masks bugs by making required fields behave like optional ones.
```typescript
// Bad - hides missing values
to: (value: string) => value?.toLowerCase() || ''

// Good - let TypeORM catch it
to: (value: string) => value.toLowerCase()
```

**Don't forget soft delete filter on unique indexes**
Without the `where` clause, you can't reuse the same email after soft delete. Remember: raw SQL uses database column names (snake_case).
```typescript
// Bad - can't reuse email after delete
@Index(['email'], { unique: true })

// Good - email can be reused
// IMPORTANT: Use 'deleted_at' (DB column), not 'deletedAt' (property)
@Index(['email'], { unique: true, where: '"deleted_at" IS NULL' })
```

**Don't rehash already hashed passwords**
Without the check, updates will hash an already-hashed password.
```typescript
// Bad - hashes the hash on updates
async hashPassword() {
  this.password = await argon2.hash(this.password);
}

// Good - only hashes plain text
async hashPassword() {
  if (this.password && !this.password.startsWith('$argon2')) {
    this.password = await argon2.hash(this.password);
  }
}
```

**Don't expose sensitive fields**
Two layers of protection: exclude from queries AND exclude from JSON.
```typescript
// Layer 1: Never load from DB
@Column({ type: 'text', select: false })
public password: string;

// Layer 2: Never serialize
toJSON() {
  const { password, ...result } = this;
  return result;
}
```

Services add a third layer by converting entities to domain objects that leave secret fields out (see [Service Standards](../service.md)).

**Other common mistakes:**
- Using auto-increment IDs instead of UUID
- Using plural table names (`users` instead of `user`)
- Forgetting `public` modifier on properties
- Using bare `@CreateDateColumn()` instead of `@CreateDateColumn({ type: 'timestamptz' })`
- Changing an entity without adding a migration
