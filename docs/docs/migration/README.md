# Database Migrations

Yew Search uses [TypeORM migrations](https://typeorm.io/migrations) to manage database schema changes in a version-controlled, reversible way.

## Overview

Migrations allow you to:
- **Track schema changes** in version control (Git)
- **Apply changes incrementally** in development and production
- **Rollback changes** if something goes wrong
- **Collaborate safely** with multiple developers
- **Avoid data loss** from schema synchronization

**IMPORTANT:** Never use `synchronize: true` in production. It can drop tables and cause data loss.

## Quick Start

### Check Migration Status

See which migrations have run and which are pending:

```bash
npm run migration-pg:show
```

### Run Pending Migrations

Apply all pending migrations to your database:

```bash
npm run migration-pg:run
```

### Rollback Last Migration

Revert the most recently applied migration:

```bash
npm run migration-pg:revert
```

## Creating Migrations

### Method 1: Auto-Generate from Entity Changes (Recommended)

TypeORM can automatically generate migrations by comparing your entities to the database schema.

**Workflow:**

1. Modify an entity file (e.g., add a column)
2. Generate migration from changes:
   ```bash
   npm run migration-pg:generate -- src/migrations/pg/AddEmailVerification
   ```
3. Review the generated migration file
4. Test on development database:
   ```bash
   npm run migration-pg:run
   ```
5. Commit migration to Git

**Example:**

```bash
# After adding a new field to UserEntity
npm run migration-pg:generate -- src/migrations/pg/add-user-preferences

# TypeORM generates: src/migrations/pg/1234567890-add-user-preferences.ts
# Review, test, commit
```

### Method 2: Create Empty Migration for Manual SQL

For complex changes or raw SQL, create an empty migration template:

```bash
npm run migration-pg:create -- src/migrations/pg/add-custom-indexes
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
  migrations: ['src/migrations/pg/*{.ts,.js}'],
  synchronize: false, // NEVER true with migrations!
});
```

### 2. NestJS Module (`backend/src/app.module.ts`)

The runtime configuration for your application:

```typescript
TypeOrmModule.forRootAsync({
  useFactory: (configService: ConfigService) => ({
    // ... database settings
    synchronize: configService.get('NODE_ENV') === 'development',
    autoLoadEntities: true,
  }),
})
```

**IMPORTANT:** Set `synchronize: false` in production to prevent automatic schema changes.

## Available Scripts

All migration scripts are defined in `backend/package.json`:

| Script | Description |
|--------|-------------|
| `npm run migration-pg:show` | Show migration status (which have run) |
| `npm run migration-pg:run` | Run all pending migrations |
| `npm run migration-pg:revert` | Rollback the last executed migration |
| `npm run migration-pg:generate -- src/migrations/pg/name` | Auto-generate migration from entity changes |
| `npm run migration-pg:create -- src/migrations/pg/name` | Create empty migration template |

## Best Practices

### 1. Always Review Auto-Generated Migrations

TypeORM's auto-generation is helpful but not perfect. Always review generated SQL before running:

```bash
npm run migration-pg:generate -- src/migrations/pg/update-user
# Open src/migrations/pg/*-update-user.ts and review the SQL
```

### 2. Test Both Up and Down

Always test that migrations can be rolled back:

```bash
npm run migration-pg:run      # Apply migration
npm run migration-pg:revert   # Test rollback
npm run migration-pg:run      # Re-apply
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
npm run migration-pg:create -- src/migrations/pg/add-user-preferences
npm run migration-pg:create -- src/migrations/pg/add-integration-retry

# Bad - Combined (harder to revert selectively)
npm run migration-pg:create -- src/migrations/pg/multiple-changes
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
pg_dump -U postgres -d yew > backup_$(date +%Y%m%d_%H%M%S).sql

# Run migration
npm run migration-pg:run

# If needed, restore
psql -U postgres -d yew < backup_20260118_120000.sql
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
npm run migration-pg:show

# After pulling changes
npm run migration-pg:run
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
   npm run migration-pg:generate -- src/migrations/pg/add-email-verified
   ```

3. Review and test:
   ```bash
   npm run migration-pg:run
   ```

### Renaming a Column

TypeORM can't auto-detect renames, so create manually:

```bash
npm run migration-pg:create -- src/migrations/pg/rename-user-status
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
npm run migration-pg:create -- src/migrations/pg/add-user-email-index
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

### Development Environment

```bash
# Pull latest code
git pull

# Run any new migrations
npm run migration-pg:run

# Start dev server
npm run start:dev
```

### Production Environment

```bash
# Backup database first!
pg_dump -U postgres -d yew_production > backup_$(date +%Y%m%d_%H%M%S).sql

# Pull latest code
git pull

# Install dependencies (if needed)
npm install

# Run migrations
npm run migration-pg:run

# Restart application
pm2 restart yew-backend
```

## Troubleshooting

### Migration Failed - How to Recover

If a migration fails halfway through:

```bash
# 1. Check what went wrong
npm run migration-pg:show

# 2. Try to revert (if possible)
npm run migration-pg:revert

# 3. Or manually fix database and update migrations table
psql -U postgres -d yew
SELECT * FROM migrations ORDER BY timestamp DESC;
DELETE FROM migrations WHERE timestamp = 1234567890;  -- Remove failed entry

# 4. Fix the migration SQL and try again
npm run migration-pg:run
```

### Migration Already Applied

If you see "migration already applied" error:

```bash
# Check status
npm run migration-pg:show

# If it shows as applied but didn't actually run, manually remove from migrations table
psql -U postgres -d yew
DELETE FROM migrations WHERE name = 'MigrationName1234567890';
```

### Entity and Database Out of Sync

If your entities don't match the database:

```bash
# Generate migration to fix differences
npm run migration-pg:generate -- src/migrations/pg/sync-schema

# Review carefully before running!
cat src/migrations/pg/*-sync-schema.ts

# Apply if correct
npm run migration-pg:run
```

## Migration History

### Initial Migration (2026-01-18)

**fix-all-timestamps-to-timestamptz**
- Converted all timestamp columns to timestamptz across 5 tables
- Fixed timezone inconsistency causing polling issues
- See: `src/migrations/pg/1737225600000-fix-all-timestamps-to-timestamptz.ts`

## Resources

- [TypeORM Migrations Documentation](https://typeorm.io/migrations)
- [PostgreSQL ALTER TABLE Documentation](https://www.postgresql.org/docs/current/sql-altertable.html)
- [Backend Plans: Migration System Research](/backend/plans/migrations.md)
- [Backend Plans: Polling Issues and Fixes](/backend/plans/polling-issues.md)

## Support

If you encounter issues with migrations:

1. Check the [Troubleshooting](#troubleshooting) section above
2. Review the migration file comments for context
3. Check `backend/plans/migrations.md` for detailed research
4. Open an issue on GitHub with migration logs
