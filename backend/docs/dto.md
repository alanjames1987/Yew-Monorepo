# DTO (Data Transfer Object) Standards

DTOs define the shape of data sent to and received from API endpoints. They provide type safety, validation, and Swagger documentation.

## Core Principles

**Separate request and response DTOs**
Request DTOs handle input validation. Response DTOs shape output and generate Swagger docs.

**Always use class instances**
Controllers must return `new ResponseDTO()`, not plain objects. Swagger documentation depends on this.

**Extend base classes**
Use `BaseReadManyQueryDTO` and `BaseReadManyResponseDTO` for pagination/sorting consistency.

**Validation and documentation together**
Combine `class-validator` decorators with `@ApiProperty` decorators on every field.

## File Structure

```
module-name/
├── dto/
│   ├── request.dto.ts    # Query and body DTOs
│   └── response.dto.ts   # Response DTOs and result classes
```

## Request DTOs

### Query Parameters (GET requests)

For filtering, pagination, and sorting in list endpoints.

```typescript
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';
import { BaseReadManyQueryDTO } from '../../../dto/requests';

export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Search query string',
    example: 'john@example.com',
  })
  @IsOptional()
  @IsString()
  public q?: string;

  @ApiPropertyOptional({
    description: 'Filter by status',
    example: 'active',
    enum: ['active', 'inactive'],
  })
  @IsOptional()
  @IsString()
  public status?: string;

  // Build database filter from query params
  public get filter(): any {
    const filter: any = super.filter;  // Gets base filters

    if (this.q) {
      filter.$or = [
        { name: { $regex: this.q, $options: 'i' } },
        { email: { $regex: this.q, $options: 'i' } },
      ];
    }

    if (this.status) {
      filter.status = this.status;
    }

    return filter;
  }
}
```

### Body Parameters (POST/PUT/PATCH requests)

For create and update operations.

```typescript
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEmail, MinLength, MaxLength, IsOptional } from 'class-validator';

export class UserCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    description: 'User name',
    example: 'John Doe',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  public name: string;

  @ApiProperty({
    description: 'User email address',
    example: 'john@example.com',
  })
  @IsEmail()
  public email: string;

  @ApiPropertyOptional({
    description: 'Optional bio',
    example: 'Software engineer',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public bio?: string;
}
```

## Response DTOs

### Result Class

Defines the shape of a single domain object. Matches service domain interfaces.

```typescript
import { ApiProperty } from '@nestjs/swagger';

export class UserResult {
  @ApiProperty({
    type: String,
    example: 'uuid-123',
    description: 'Unique identifier',
  })
  public id: string;

  @ApiProperty({
    type: String,
    example: 'John Doe',
    description: 'User name',
  })
  public name: string;

  @ApiProperty({
    type: String,
    example: 'john@example.com',
    description: 'Email address',
  })
  public email: string;

  @ApiProperty({
    type: Date,
    example: '2025-10-23T10:30:45.123Z',
    description: 'Creation timestamp',
  })
  public createdAt: Date;

  @ApiProperty({
    type: Date,
    example: '2025-10-23T10:30:45.123Z',
    description: 'Last update timestamp',
  })
  public updatedAt: Date;
}
```

### List Response (ReadMany)

For collection endpoints that return multiple results.

```typescript
import { ApiProperty } from '@nestjs/swagger';
import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class UserReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readMany';  // Dot notation
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserReadManyQueryDTO,
    description: 'Query parameters used',
  })
  public query: UserReadManyQueryDTO;

  @ApiProperty({
    type: Number,
    description: 'Total matching results',
    example: 42,
  })
  public total: number;

  @ApiProperty({
    type: [UserResult],  // Array notation
    description: 'Array of users',
  })
  public results: UserResult[];
}
```

### Single Response (ReadOne)

For endpoints that return a single result.

```typescript
import { ApiProperty } from '@nestjs/swagger';
import { BaseReadOneResponseDTO } from '../../../dto/responses';

export class UserReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserResult,
    description: 'The requested user',
  })
  public result: UserResult;
}
```

## Common Validation Decorators

```typescript
// String validation
@IsString()
@MinLength(1)
@MaxLength(100)
@IsEmail()
@IsUrl()

// Number validation
@IsNumber()
@Min(0)
@Max(100)
@IsInt()

// Boolean validation
@IsBoolean()

// Enum validation
@IsEnum(['active', 'inactive'])

// Optional fields
@IsOptional()  // Must be first decorator

// Array validation
@IsArray()
@ArrayMinSize(1)
@ArrayMaxSize(10)

// Nested objects
@ValidateNested()
@Type(() => NestedDTO)
```

## Anti-Patterns

**❌ Don't return plain objects**
Controllers must return instantiated DTO classes.
```typescript
// Bad - plain object
@Get()
async readMany(@Query() query: QueryDTO) {
  const users = await this.service.readMany(query);
  return { users };  // Breaks Swagger!
}

// Good - instantiated DTO
@Get()
async readMany(@Query() query: QueryDTO) {
  const { total, results } = await this.service.readMany(query);
  return new UserReadManyResponseDTO({ query, total, results });
}
```

**❌ Don't skip constructors**
Every DTO needs a constructor that calls `Object.assign()`.
```typescript
// Bad - no constructor
export class UserBodyDTO {
  @IsString()
  public name: string;
}

// Good - has constructor
export class UserBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @IsString()
  public name: string;
}
```

**❌ Don't forget validation decorators**
Every field needs validation, even if just `@IsOptional()`.
```typescript
// Bad - no validation
@ApiPropertyOptional()
public name?: string;

// Good - has validation
@ApiPropertyOptional()
@IsOptional()
@IsString()
public name?: string;
```

**❌ Don't use @ApiProperty on optional fields**
Use `@ApiPropertyOptional` for optional fields.
```typescript
// Bad - required field decorator on optional field
@ApiProperty()
@IsOptional()
public bio?: string;

// Good - optional field decorator
@ApiPropertyOptional()
@IsOptional()
public bio?: string;
```

**❌ Don't forget operation names**
Response DTOs need `this.operation` set in constructor.
```typescript
// Bad - no operation
constructor(value: any) {
  super(value);
  Object.assign(this, value);
}

// Good - operation set
constructor(value: any) {
  super(value);
  this.operation = 'user.readMany';
  Object.assign(this, value);
}
```

**❌ Don't skip examples and descriptions**
Every `@ApiProperty` needs description and example for Swagger docs.
```typescript
// Bad - no docs
@ApiProperty({ type: String })
public name: string;

// Good - complete docs
@ApiProperty({
  type: String,
  description: 'User name',
  example: 'John Doe',
})
public name: string;
```

**❌ Don't forget the filter getter**
Query DTOs need a `filter` getter that builds database queries.
```typescript
// Bad - no filter getter
export class UserQueryDTO extends BaseReadManyQueryDTO {
  @IsOptional()
  @IsString()
  public status?: string;
}

// Good - has filter getter
export class UserQueryDTO extends BaseReadManyQueryDTO {
  @IsOptional()
  @IsString()
  public status?: string;

  public get filter(): any {
    const filter: any = super.filter;
    if (this.status) {
      filter.status = this.status;
    }
    return filter;
  }
}
```

**Other common mistakes:**
- ❌ Using `@ApiProperty()` instead of `@ApiPropertyOptional()` for optional fields
- ❌ Forgetting `public` modifier on properties
- ❌ Not extending base classes (`BaseReadManyQueryDTO`, `BaseReadManyResponseDTO`)
- ❌ Using underscore for result class names (`UserResult`, not `User_Result`)
