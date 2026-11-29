# Database Migrations

Yew Search uses [TypeORM migrations](https://typeorm.io/migrations) to manage database schema changes in a version-controlled, reversible way.

## Overview

Migrations allow you to:
- **Track schema changes** in version control (Git)
- **Apply changes incrementally** in development and production
- **Rollback changes** if something goes wrong
- **Collaborate safely** with multiple developers
- **Avoid data loss** from schema synchronization

**IMPORTANT:** `synchronize` is hardcoded `false` for every environment, not only production (`backend/src/app.module.ts`), so migrations are the only schema-management mechanism. In production and the Docker/homelab deployments, migrations also run **on every boot** of the backend container, through the backend `Dockerfile` `CMD`, not as a separate manual step. They are skipped in two cases: `SKIP_MIGRATIONS=true`, an escape hatch for a boot where the schema is already known to be correct (e.g. right after a raw DB restore), mirroring n8n's `N8N_SKIP_MIGRATIONS`; and `PURPOSE=integration`, the integration-worker-only container, which has no database or OpenSearch access by design.

## Quick Start

### Check Migration Status

See which migrations have run and which are pending:

```bash
pnpm run migration-pg:show
```

### Run Pending Migrations

Apply all pending migrations to your database:

```bash
pnpm run migration-pg:run
```

### Rollback Last Migration

Revert the most recently applied migration:

```bash
pnpm run migration-pg:revert
```

## Creating Migrations

### Method 1: Auto-Generate From Entity Changes (Recommended)

TypeORM can automatically generate migrations by comparing your entities to the database schema.

**Workflow:**

1. Modify an entity file (e.g., add a column)
2. Generate migration from changes:
   ```bash
   pnpm run migration-pg:generate -- src/migrations/pg/AddEmailVerification
   ```
3. Review the generated migration file
4. Test on development database:
   ```bash
   pnpm run migration-pg:run
   ```
5. Commit migration to Git

**Example:**

```bash
# After adding a new field to UserEntity
pnpm run migration-pg:generate -- src/migrations/pg/add-user-preferences

# TypeORM generates: src/migrations/pg/1234567890-add-user-preferences.ts
# Review, test, commit
```

### Method 2: Create Empty Migration for Manual SQL

For complex changes or raw SQL, create an empty migration template:

```bash
pnpm run migration-pg:create -- src/migrations/pg/add-custom-indexes
```

Then fill in the `up()` and `down()` methods manually.

## Migration File Structure

Every migration has two methods:

```typescript
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmailVerification1234567890 implements MigrationInterface {
  // up() - Apply the change
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user"
        ADD COLUMN email_verified boolean DEFAULT false;
    `);
  }

  // down() - Revert the change
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user"
        DROP COLUMN email_verified;
    `);
  }
}
```

**Key Points:**
- **`up()`**: Applies your schema change (runs when executing migration)
- **`down()`**: Reverts your schema change (runs when rolling back)
- **Transactions**: TypeORM wraps migrations in transactions automatically
- **Query Runner**: Provides database-agnostic API for schema changes

## Configuration

Migrations are configured in two places:

### 1. DataSource Configuration (`backend/src/config/typeorm.config.ts`)

This file is used by the TypeORM CLI:

```typescript
export default new DataSource({
  type: 'postgres',
  // ... database connection settings
  entities: [/* all entities */],
  migrations: [join(__dirname, '../migrations/pg/*{.ts,.js}')],
  migrationsTableName: 'migrations',
  synchronize: false, // NEVER true with migrations!
});
```

### 2. NestJS Module (`backend/src/app.module.ts`)

The runtime configuration for your application:

```typescript
TypeOrmModule.forRoot({
  // ... database settings
  autoLoadEntities: true,
  // Migrations are the only schema-management mechanism now, for
  // every environment - see the Dockerfile CMD.
  synchronize: false,
})
```

Unlike a typical NestJS setup, this is **not** conditional on `NODE_ENV` -
`synchronize: false` applies identically in local development and
production. There's no "dev auto-syncs, prod runs migrations" split here;
every environment runs migrations the same way.

## Available Scripts

All migration scripts are defined in `backend/package.json`:

| Script | Description |
|--------|-------------|
| `pnpm run migration-pg:show` | Show migration status (which have run) |
| `pnpm run migration-pg:run` | Run all pending migrations |
| `pnpm run migration-pg:revert` | Rollback the last executed migration |
| `pnpm run migration-pg:generate -- src/migrations/pg/name` | Auto-generate migration from entity changes |
| `pnpm run migration-pg:create -- src/migrations/pg/name` | Create empty migration template |
| `pnpm run migration-opensearch:run` / `:revert` / `:show` / `:create` | Same operations, for the parallel OpenSearch migration system (`src/migrations/opensearch/`) |

## Best Practices

### 1. Always Review Auto-Generated Migrations

TypeORM's auto-generation is helpful but not perfect. Always review generated SQL before running:

```bash
pnpm run migration-pg:generate -- src/migrations/pg/update-user
# Open src/migrations/pg/*-update-user.ts and review the SQL
```

### 2. Test Both Up and Down

Always test that migrations can be rolled back:

```bash
pnpm run migration-pg:run      # Apply migration
pnpm run migration-pg:revert   # Test rollback
pnpm run migration-pg:run      # Re-apply
```

### 3. Use Descriptive Names

Good migration names describe the change:
- ✅ `add-user-email-verification`
- ✅ `fix-timestamps-to-timestamptz`
- ✅ `create-integration-indexes`
- ❌ `update1`
- ❌ `migration`
- ❌ `fix`

### 4. One Logical Change Per Migration

Keep migrations focused on a single logical change:

```bash
# Good - Separate migrations
pnpm run migration-pg:create -- src/migrations/pg/add-user-preferences
pnpm run migration-pg:create -- src/migrations/pg/add-integration-retry

# Bad - Combined (harder to revert selectively)
pnpm run migration-pg:create -- src/migrations/pg/multiple-changes
```

### 5. Never Edit Existing Migrations

Once a migration has been committed and run in any environment (dev, staging, production), **never edit it**.

Instead:
- Create a new migration to fix the issue
- Or revert the old migration and create a new one

### 6. Commit Migrations to Git

Migrations are code. Always commit them:

```bash
git add src/migrations/pg/
git add src/**/entities/*.entity.ts  # If you changed entities
git commit -m "Add migration for user preferences"
```

### 7. Backup Before Production Migrations

Always backup your production database before running migrations:

```bash
# PostgreSQL backup
pg_dump -U postgres -d "$POSTGRES_DB" > backup_$(date +%Y%m%d_%H%M%S).sql

# Run migration
pnpm run migration-pg:run

# If needed, restore
psql -U postgres -d "$POSTGRES_DB" < backup_20260118_120000.sql
```

### 8. Use Safe SQL Patterns

Write SQL that's safe to run multiple times when possible:

```sql
-- ❌ WRONG - Fails if column exists
ALTER TABLE user ADD COLUMN email varchar(255);

-- ✅ CORRECT - Safe to run multiple times
ALTER TABLE user ADD COLUMN IF NOT EXISTS email varchar(255);
```

### 9. Document Complex Migrations

Add comments to explain non-obvious changes:

```typescript
export class FixTimestamps1234567890 implements MigrationInterface {
  /**
   * Converting timestamp to timestamptz requires specifying the timezone
   * for existing data. We assume all timestamps are UTC (from JavaScript Date objects).
   */
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user"
        ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';
    `);
  }
}
```

### 10. Check Migration Status Regularly

Make it a habit to check migration status:

```bash
# Before starting work
pnpm run migration-pg:show

# After pulling changes
pnpm run migration-pg:run
```

## Common Workflows

### Adding a New Column

1. Add column to entity:
   ```typescript
   @Column({ type: 'boolean', default: false })
   public emailVerified: boolean;
   ```

2. Generate migration:
   ```bash
   pnpm run migration-pg:generate -- src/migrations/pg/add-email-verified
   ```

3. Review and test:
   ```bash
   pnpm run migration-pg:run
   ```

### Renaming a Column

TypeORM can't auto-detect renames, so create manually:

```bash
pnpm run migration-pg:create -- src/migrations/pg/rename-user-status
```

Then write the SQL:

```typescript
public async up(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`
    ALTER TABLE "user"
      RENAME COLUMN status TO account_status;
  `);
}

public async down(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`
    ALTER TABLE "user"
      RENAME COLUMN account_status TO status;
  `);
}
```

### Adding an Index

```bash
pnpm run migration-pg:create -- src/migrations/pg/add-user-email-index
```

```typescript
public async up(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`
    CREATE INDEX IF NOT EXISTS idx_user_email ON "user"(email);
  `);
}

public async down(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`
    DROP INDEX IF EXISTS idx_user_email;
  `);
}
```

## Deployment

### Local Development

```bash
# Pull latest code
git pull

# Run any new migrations
pnpm run migration-pg:run
pnpm run migration-opensearch:run

# Start dev server
pnpm run start:dev
```

### Production / Homelab (Docker)

There's no manual migration step. The backend's `Dockerfile` `CMD` runs both migration sets before it starts the server:

```bash
[ "$SKIP_MIGRATIONS" = "true" ] || [ "$PURPOSE" = "integration" ] || (pnpm run migration-pg:run:prod && pnpm run migration-opensearch:run:prod) && exec node --enable-source-maps dist/main
```

Deploying a new backend image (pulling it and recreating the container on the homelab server) is what triggers this. See [CI/CD](../ci_cd/README.md) for how images are built and deployed. The GitLab CI `manual-run-production-migration` job targets the old AWS deployment and is obsolete.

## Troubleshooting

### Migration Failed - How to Recover

If a migration fails halfway through:

```bash
# 1. Check what went wrong
pnpm run migration-pg:show

# 2. Try to revert (if possible)
pnpm run migration-pg:revert

# 3. Or manually fix database and update migrations table
psql -U postgres -d "$POSTGRES_DB"
SELECT * FROM migrations ORDER BY timestamp DESC;
DELETE FROM migrations WHERE timestamp = 1234567890;  -- Remove failed entry

# 4. Fix the migration SQL and try again
pnpm run migration-pg:run
```

### Migration Already Applied

If you see "migration already applied" error:

```bash
# Check status
pnpm run migration-pg:show

# If it shows as applied but didn't actually run, manually remove from migrations table
psql -U postgres -d "$POSTGRES_DB"
DELETE FROM migrations WHERE name = 'MigrationName1234567890';
```

### Entity and Database Out of Sync

If your entities don't match the database:

```bash
# Generate migration to fix differences
pnpm run migration-pg:generate -- src/migrations/pg/sync-schema

# Review carefully before running!
cat src/migrations/pg/*-sync-schema.ts

# Apply if correct
pnpm run migration-pg:run
```

## Migration Files

- Postgres migrations are in `backend/src/migrations/pg/`. The first one, `1793367888341-InitialSchema.ts`, creates the whole schema as of 2026-10-30; earlier incremental migrations were consolidated into it when migrations started running on every boot. Later migrations build on it.
- OpenSearch has its own, separate migration system in `backend/src/migrations/opensearch/` (run with the `migration-opensearch:*` scripts). It records applied migrations in a ledger index, the OpenSearch counterpart to the Postgres `migrations` table, and runs right after the Postgres migrations in the Dockerfile `CMD`.

## Resources

- [TypeORM Migrations Documentation](https://typeorm.io/migrations)
- [PostgreSQL ALTER TABLE Documentation](https://www.postgresql.org/docs/current/sql-altertable.html)

## Support

If you encounter issues with migrations:

1. Check the [Troubleshooting](#troubleshooting) section above
2. Review the migration file comments for context
3. Open an issue on GitHub with migration logs
