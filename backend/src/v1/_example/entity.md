# TypeORM Entity Standards and Patterns

This document outlines the coding standards, patterns, and conventions used for TypeORM entities in this NestJS application, as observed from the `User` entity.

## Core Principles

1. **Explicit Column Naming**: Property names must match database column names exactly. TypeORM does NOT convert camelCase to snake_case automatically.

2. **Required vs Optional**: Every column must either have a `default` value OR be required (no default). There is no middle ground.

3. **No Defensive Fallbacks**: Do not use optional chaining (`?.`) or fallbacks (`|| ''`) in transformers for required fields. Let TypeORM and validators catch errors.

4. **Null Handling**: If a field is optional, use `nullable: true`, `default: null`, and type as `Type | null`. Handle null explicitly in transformers.

5. **Sensible Defaults**:
   - Strings: `default: ''` (empty) or no default (required)
   - Booleans: `default: false` or `default: true`
   - Numbers: `default: 0` or no default (required)
   - Objects: `default: {}` or `default: null`
   - Arrays: `default: []` or `default: null`

## File Structure

### Location
```
module-name/
└── entities/
    ├── entity-name.entity.ts
    └── entity-name.entity.spec.ts
```

### Naming Conventions
- **File names**: `{entity-name}.entity.ts` (kebab-case)
- **Test files**: `{entity-name}.entity.spec.ts`
- **Class names**: `{PascalCase}Entity` (e.g., `UserEntity`, `IntegrationEntity`)
- **Property names**: Match database column names exactly (snake_case in DB = snake_case in entity, camelCase in DB = camelCase in entity)
- **Table names**: Use plural snake_case (e.g., `users`, `user_integrations`)

## Entity Structure

### Basic Template

```typescript
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
  BeforeInsert,
  BeforeUpdate,
  OneToMany,
  ManyToOne,
} from 'typeorm';

import { IsEmail, MinLength } from 'class-validator';

@Entity('table_name')
@Index(['field1', 'field2'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class NameEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // Column definitions...

  @CreateDateColumn()
  public createdAt: Date;

  @UpdateDateColumn()
  public updatedAt: Date;

  @DeleteDateColumn()
  public deletedAt: Date | null;

  // Relations...

  // Lifecycle hooks...

  // Helper methods...
}
```

## Import Organization

Organize imports in this order:
1. TypeORM decorators and utilities
2. Class-validator decorators
3. Third-party libraries (e.g., `argon2`)
4. Related entity imports (commented if not yet implemented)

Add blank lines between import groups.

## Decorators

### @Entity

```typescript
@Entity('table_name')
export class EntityName {
  // Use plural snake_case for table names
  // Example: 'users', 'user_integrations'
}
```

### @Index

```typescript
// Unique index with soft delete awareness
@Index(['email'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})

// Composite index
@Index(['userId', 'integrationId'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})

// Regular index
@Index(['field'])
```

**Patterns**:

- Place `@Index` decorators at class level, before the class definition
- For unique constraints, include `where: '"deletedAt" IS NULL'` to allow soft-deleted duplicates
- Use array syntax for fields: `['field1', 'field2']`
- Use double quotes around column names in `where` clauses

## Column Types

### Primary Key

```typescript
@PrimaryGeneratedColumn('uuid')
public id: string;
```

**Patterns**:
- Always use UUID strategy: `'uuid'`
- Property type is always `string`
- Use `public` modifier
- Primary keys are auto-generated, never required in input

### String Columns

```typescript
// Optional column with default value
@Column({
  type: 'varchar',
  length: 255,
  default: '',
})
public name: string;

// Required column (no default)
@Column({
  type: 'varchar',
  length: 255,
})
public email: string;

// Long text column (required)
@Column({
  type: 'text',
  select: false,  // Exclude from default queries
})
public sensitiveData: string;

// Optional long text
@Column({
  type: 'text',
  nullable: true,
  default: null,
})
public description: string | null;
```

**Patterns**:
- Use `varchar` with explicit `length` for short strings (typically 255)
- Use `text` for long or unlimited strings
- **Provide `default` value OR make column required (no middle ground)**
- If no default is provided, column is required (non-nullable)
- If column is optional, use `nullable: true` and `default: null`, type as `Type | null`
- Use `select: false` for sensitive fields (passwords, tokens)
- For required strings with defaults, use empty string: `default: ''`

### Email Columns

```typescript
@Column({
  type: 'varchar',
  length: 255,
  unique: true,
  transformer: {
    to: (value: string) => {
      // Only normalize if value exists (required field)
      return value.replace(/[\t\s]+/g, '').toLowerCase();
    },
    from: (value: string) => value,
  },
})
@IsEmail()
public email: string;
```

**Patterns**:
- Mark as `unique: true` at column level
- Use transformer to normalize (remove whitespace, lowercase)
- Add `@IsEmail()` validator decorator
- **Do not use optional chaining (`?.`) or fallback (`|| ''`) in transformers for required fields**
- Email columns are typically required (no `nullable: true` or default value)
- Let TypeORM/validation handle missing values - don't mask errors with fallbacks

### Password Columns
```typescript
@Column({
  type: 'text',
  select: false,
})
@MinLength(8, {
  message: '19284372198',  // Error code reference
})
public password: string;
```

**Patterns**:
- Always use `select: false` to exclude from queries
- Use `@MinLength()` validator with error code in message
- Use `text` type (hashed passwords can be long)
- Password columns are required (no `nullable: true` or default)
- Validation applies to plaintext before hashing

### Timestamp Columns

```typescript
@CreateDateColumn()
public createdAt: Date;

@UpdateDateColumn()
public updatedAt: Date;

@DeleteDateColumn()
public deletedAt: Date | null;
```

**Patterns**:
- Use TypeORM's special column decorators
- `deletedAt` should be nullable: `Date | null`
- Always include all three for soft-delete support
- TypeORM auto-generates these values (not required in input)
- **Property names must match database column names exactly**
- If database uses snake_case (created_at), use snake_case in entity
- If database uses camelCase (createdAt), use camelCase in entity
- TypeORM does NOT automatically convert camelCase to snake_case

### Boolean Columns

```typescript
// Required boolean (with default false)
@Column({
  type: 'boolean',
  default: false,
})
public isActive: boolean;

// Required boolean (with default true)
@Column({
  type: 'boolean',
  default: true,
})
public isVerified: boolean;

// Optional boolean (nullable)
@Column({
  type: 'boolean',
  nullable: true,
  default: null,
})
public marketingOptIn: boolean | null;
```

**Patterns**:
- Boolean columns typically have `default: false` or `default: true`
- Use nullable boolean only when three states are needed (true/false/unknown)
- Type as `boolean` for required, `boolean | null` for optional

### Numeric Columns

```typescript
// Required integer with default
@Column({
  type: 'integer',
  default: 0,
})
public loginCount: number;

// Required integer (no default - must be provided)
@Column({
  type: 'integer',
})
public age: number;

// Optional integer
@Column({
  type: 'integer',
  nullable: true,
  default: null,
})
public score: number | null;

// Decimal/float
@Column({
  type: 'decimal',
  precision: 10,
  scale: 2,
  default: 0.00,
})
public balance: number;
```

**Patterns**:
- Use `integer` for whole numbers, `decimal` for precision numbers, `float` for approximate
- For counters and metrics, use `default: 0`
- For required business values, omit default
- Specify `precision` and `scale` for decimal columns

### Date Columns

```typescript
// Required date (user must provide)
@Column({
  type: 'timestamp',
})
public birthDate: Date;

// Optional date
@Column({
  type: 'timestamp',
  nullable: true,
  default: null,
})
public lastLoginAt: Date | null;

// Date with default to current time
@Column({
  type: 'timestamp',
  default: () => 'CURRENT_TIMESTAMP',
})
public registeredAt: Date;
```

**Patterns**:
- Use `timestamp` for date+time, `date` for date-only
- For audit dates, use `@CreateDateColumn()` and `@UpdateDateColumn()`
- For optional dates, use `nullable: true` and `default: null`

### JSON Columns

```typescript
// Required JSON with default
@Column({
  type: 'jsonb',
  default: {},
})
public settings: Record<string, any>;

// Optional JSON
@Column({
  type: 'jsonb',
  nullable: true,
  default: null,
})
public metadata: Record<string, any> | null;
```

**Patterns**:
- Use `jsonb` in PostgreSQL for better performance
- Use `default: {}` or `default: []` for required JSON fields
- Type as `Record<string, any>`, or create an interface for structure

### Enum Columns

```typescript
export enum UserRole {
  ADMIN = 'admin',
  USER = 'user',
  GUEST = 'guest',
}

// Required enum with default
@Column({
  type: 'enum',
  enum: UserRole,
  default: UserRole.USER,
})
public role: UserRole;

// Optional enum
@Column({
  type: 'enum',
  enum: UserRole,
  nullable: true,
  default: null,
})
public secondaryRole: UserRole | null;
```

**Patterns**:
- Define enum outside entity class
- Use string enums for database compatibility
- Provide sensible defaults for required enums
- Type property with the enum type

## Transformers

### Column Transformers

```typescript
// Required field transformer - no null handling
@Column({
  transformer: {
    to: (value: string) => {
      // Transform before saving to database
      return value.toLowerCase().trim();
    },
    from: (value: string) => {
      // Transform when loading from database
      return value;
    },
  },
})
public email: string;

// Optional field transformer - handle null explicitly
@Column({
  nullable: true,
  default: null,
  transformer: {
    to: (value: string | null) => {
      // Only transform non-null values
      if (value === null || value === undefined) {
        return null;
      }
      return value.toLowerCase().trim();
    },
    from: (value: string | null) => value,
  },
})
public nickname: string | null;
```

**Patterns**:
- Use `to` for pre-save transformations (normalization, formatting)
- Use `from` for post-load transformations (decryption, parsing)
- **For required fields: Do NOT use optional chaining or fallbacks**
- **For optional fields: Explicitly check for null/undefined and return null**
- Let TypeORM's type system and validators catch missing required values
- Don't mask validation errors with defensive programming in transformers
- Keep transformations simple and predictable
- Match transformer parameter types to column nullability (`string` vs `string | null`)

## Lifecycle Hooks

### BeforeInsert and BeforeUpdate

```typescript
@BeforeInsert()
@BeforeUpdate()
async hookName() {
  // Only execute logic if needed
  if (this.field && !this.field.startsWith('$prefix')) {
    this.field = await transform(this.field);
  }
}
```

**Patterns**:

- Stack decorators when same logic applies to both insert and update
- Make hooks `async` if they perform asynchronous operations
- Check if field should be processed (avoid re-processing)
- Use guard clauses to prevent unnecessary work

### Password Hashing Example

```typescript
@BeforeInsert()
@BeforeUpdate()
async hashPassword() {
  // Only hash if password was modified and not already hashed
  if (this.password && !this.password.startsWith('$argon2')) {
    this.password = await argon2.hash(this.password);
  }
}
```

**Patterns**:

- Check if password exists
- Verify it's not already hashed (check for hash prefix)
- Use argon2 for password hashing
- Make method async

## Helper Methods

### Password Verification

```typescript
async verifyPassword(plainPassword: string): Promise<boolean> {
  try {
    return await argon2.verify(this.password, plainPassword);
  } catch {
    return false;
  }
}
```

**Patterns**:

- Create helper methods for common operations
- Use explicit return types: `Promise<boolean>`
- Handle errors gracefully (return false on verification failure)
- Keep methods focused on single responsibility

### JSON Serialization

```typescript
toJSON() {
  const { password, ...result } = this;
  return result;
}
```

**Patterns**:

- Override `toJSON()` to control serialization
- Use destructuring to exclude sensitive fields
- Return clean object without sensitive data
- No explicit return type needed (inferred)

## Relations

### One-to-Many

```typescript
@OneToMany(() => RelatedEntity, (related) => related.foreignKey)
public relatedEntities: RelatedEntity[];
```

### Many-to-One

```typescript
@ManyToOne(() => ParentEntity, (parent) => parent.children)
public parent: ParentEntity;

@Column()
public parentId: string;
```

**Patterns**:

- Comment out relations until both entities are implemented
- Use lazy loading with function syntax: `() => Entity`
- Explicitly define both sides of the relationship
- Include foreign key column for many-to-one relations
- Use plural names for one-to-many/many-to-many relations

## Validation

### Class Validator Decorators

```typescript
@Column()
@IsEmail()
public email: string;

@Column()
@MinLength(8, {
  message: 'ERROR_CODE_REFERENCE',
})
public password: string;
```

**Patterns**:

- Apply validators directly to entity properties
- Use error codes as validation messages for consistency
- Common validators: `@IsEmail()`, `@MinLength()`, `@IsOptional()`, `@IsString()`

## Access Modifiers

All properties should use `public` modifier:
```typescript
public id: string;
public name: string;
public email: string;
```

## Soft Deletes

### Implementation

```typescript
@DeleteDateColumn()
public deletedAt: Date | null;
```

### Index Configuration

```typescript
@Index(['email'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
```

**Patterns**:

- Use `@DeleteDateColumn()` for soft delete support
- Type as `Date | null` (not just `Date`)
- Add `where` clause to unique indexes to allow soft-deleted duplicates
- TypeORM automatically filters soft-deleted records in queries

## Common Patterns

### Timestamp Fields

All entities should include:
```typescript
@CreateDateColumn()
public createdAt: Date;

@UpdateDateColumn()
public updatedAt: Date;

@DeleteDateColumn()
public deletedAt: Date | null;
```

### UUID Primary Keys

All entities should use:
```typescript
@PrimaryGeneratedColumn('uuid')
public id: string;
```

### Sensitive Data

For passwords, tokens, API keys:
```typescript
@Column({
  type: 'text',
  select: false,
})
public sensitiveField: string;
```

And exclude from JSON:
```typescript
toJSON() {
  const { password, apiKey, token, ...result } = this;
  return result;
}
```

### Normalized Fields

For emails, usernames, or other fields requiring normalization:
```typescript
// Required normalized field
@Column({
  type: 'varchar',
  length: 255,
  transformer: {
    to: (value: string) => {
      return value.toLowerCase().trim();
    },
    from: (value: string) => value,
  },
})
public email: string;

// Optional normalized field
@Column({
  type: 'varchar',
  length: 255,
  nullable: true,
  default: null,
  transformer: {
    to: (value: string | null) => {
      if (value === null || value === undefined) {
        return null;
      }
      return value.toLowerCase().trim();
    },
    from: (value: string | null) => value,
  },
})
public nickname: string | null;
```

## Required vs Optional Fields - Decision Matrix

### When to use defaults:
- **Use `default: ''`**: For optional string fields where empty string is meaningful (e.g., `name`, `bio`)
- **Use `default: null`**: For truly optional fields that may not have a value (e.g., `middleName`, `company`)
- **Use `default: false`**: For optional boolean flags (e.g., `isVerified`, `isActive`)
- **Use `default: 0`**: For optional numeric counters (e.g., `loginCount`, `score`)

### When to make fields required (no default):
- **Identity fields**: email, username (must be provided)
- **Security fields**: password (must be provided)
- **Critical business data**: Fields essential to entity purpose
- **Foreign keys**: When relationship is mandatory

### Rule of thumb:
- Can the entity exist without this value? → Use `nullable: true` + `default: null`
- Should the entity have an empty value by default? → Use appropriate default
- Must the user/system provide this value? → No default, make required

## Column Naming Convention

TypeORM does **NOT** automatically convert property names to database column names. The property name in your entity class must **exactly match** the column name in your database.

### Examples:
```typescript
// Database column: created_at
@CreateDateColumn()
public created_at: Date;  // ✓ Correct - matches DB exactly

@CreateDateColumn()
public createdAt: Date;  // ✗ Wrong - will not find column 'createdAt'

// Database column: userId
@Column()
public userId: string;  // ✓ Correct if DB uses camelCase

@Column()
public user_id: string;  // ✓ Correct if DB uses snake_case
```

### Explicit Column Naming (Alternative):
If you want different property names than DB columns:
```typescript
@Column({ name: 'created_at' })
public createdAt: Date;  // Property is camelCase, DB column is snake_case
```

**Recommendation**: Keep property names matching DB column names to avoid confusion.

## Anti-Patterns to Avoid

1. Don't forget `public` modifier on properties
2. Don't use auto-increment IDs (use UUID)
3. Don't forget `select: false` on sensitive fields
4. Don't forget `toJSON()` override for entities with sensitive data
5. Don't forget `where: '"deletedAt" IS NULL'` on unique indexes
6. Don't re-hash already hashed passwords (check prefix first)
7. Don't use `UserEntity` naming for non-entity classes (entity classes must end with `Entity`)
8. Don't use optional chaining (`?.`) or fallbacks (`|| ''`) in transformers for required fields
9. Don't use singular table names (use plural: `users`, not `user`)
10. Don't forget try-catch in verification methods
11. Don't assume TypeORM converts camelCase to snake_case (it doesn't)
12. Don't create fields without either a default value or making them required

## Testing Considerations

When writing entity tests (`*.entity.spec.ts`):
- Test lifecycle hooks independently
- Test transformers with edge cases (null, undefined, whitespace)
- Test helper methods (password verification, etc.)
- Test JSON serialization excludes sensitive fields
- Verify unique constraints work correctly with soft deletes
