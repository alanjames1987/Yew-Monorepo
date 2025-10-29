# NestJS DTO (Data Transfer Object) Standards

This document outlines the patterns and conventions for implementing Data Transfer Objects (DTOs) in this NestJS application.

## Overview

DTOs define the shape of data sent to and received from API endpoints. They provide type safety, validation, and Swagger documentation. This application uses separate DTOs for requests and responses.

## File Structure

### Directory Organization

```
module-name/
├── dto/
│   ├── request.dto.ts    # Query, body, and param DTOs
│   └── response.dto.ts   # Response DTOs and result classes
```

### Naming Conventions

#### Request DTOs
- **Query Parameters**: `{ModuleName}ReadMany QueryDTO`
- **Body Parameters**: `{ModuleName}{Operation}BodyDTO`
- **Path Parameters**: Usually just typed as `string` in controller, no DTO needed

Examples:
- `IntegrationReadManyQueryDTO`
- `UserCreateOneBodyDTO`
- `OrderUpdateOneBodyDTO`

#### Response DTOs
- **Result Classes**: `{ModuleName}Result`
- **List Responses**: `{ModuleName}ReadManyResponseDTO`
- **Single Responses**: `{ModuleName}ReadOneResponseDTO`
- **Operation Responses**: `{ModuleName}{Operation}ResponseDTO`

Examples:
- `IntegrationResult`
- `IntegrationReadManyResponseDTO`
- `UserCreateOneResponseDTO`

## Request DTOs

### Query Parameter DTO

Used for filtering, pagination, and sorting in GET requests.

```typescript
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { FilterQuery } from 'mongoose';

import { BaseReadManyQueryDTO } from '../../../dto/requests';

export class ModuleNameReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Search query string',
    example: 'example search',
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

  @ApiPropertyOptional({
    description: 'Filter by category',
    example: 'electronics',
  })
  @IsOptional()
  @IsString()
  public category?: string;

  public get filter(): FilterQuery<any> {
    const filter: FilterQuery<any> = super.filter;

    if (this.q) {
      filter.$or = [
        { name: { $regex: this.q, $options: 'i' } },
        { description: { $regex: this.q, $options: 'i' } },
      ];
    }

    if (this.status) {
      filter.status = this.status;
    }

    if (this.category) {
      filter.category = this.category;
    }

    return filter;
  }
}
```

**Patterns**:
- Extend `BaseReadManyQueryDTO` (includes pagination and sorting)
- Constructor accepts `any` and calls `super()` then `Object.assign()`
- Use `@ApiPropertyOptional()` for all query parameters (they're optional)
- Use class-validator decorators: `@IsString()`, `@IsNumber()`, `@IsOptional()`
- Include `description` and `example` in API property decorator
- Use `public` modifier for all properties
- Implement `filter` getter to build database query
- Chain getter calls: start with `super.filter` and add to it

### Body Parameter DTO

Used for POST, PUT, PATCH request bodies.

```typescript
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEmail, MinLength, MaxLength } from 'class-validator';

export class ModuleNameCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    description: 'Name of the resource',
    example: 'Example Name',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  public name: string;

  @ApiPropertyOptional({
    description: 'Optional description',
    example: 'This is a description',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public description?: string;

  @ApiProperty({
    description: 'Email address',
    example: 'user@example.com',
  })
  @IsEmail()
  public email: string;
}
```

**Patterns**:
- Use `@ApiProperty()` for required fields
- Use `@ApiPropertyOptional()` for optional fields
- Add validation decorators (`@IsString()`, `@IsEmail()`, `@MinLength()`, etc.)
- Include `description` and `example` for all properties
- Use `public` modifier
- Constructor with `Object.assign()`
- Optional decorator (`@IsOptional()`) always comes before other validators

### Validation Decorators

Common class-validator decorators:

```typescript
// String validation
@IsString()
@IsOptional()
@MinLength(3)
@MaxLength(100)
@IsEmail()
@IsUrl()
@Matches(/^[a-z0-9-]+$/)  // Regex pattern

// Number validation
@IsNumber()
@IsInt()
@Min(0)
@Max(100)
@Type(() => Number)  // Transform string to number

// Boolean validation
@IsBoolean()
@Type(() => Boolean)

// Date validation
@IsDate()
@Type(() => Date)

// Enum validation
@IsEnum(['active', 'inactive'])

// Array validation
@IsArray()
@ArrayMinSize(1)
@ArrayMaxSize(10)

// Nested object validation
@ValidateNested()
@Type(() => NestedDTO)
```

## Response DTOs

### Result Class

Defines the shape of a single domain object in responses.

```typescript
import { ApiProperty } from '@nestjs/swagger';

export class ModuleNameResult {
  @ApiProperty({
    type: String,
    example: 'abc-123-def',
    description: 'Unique identifier',
  })
  public id: string;

  @ApiProperty({
    type: String,
    example: 'Example Name',
    description: 'Name of the resource',
  })
  public name: string;

  @ApiProperty({
    type: String,
    example: 'This is a description',
    description: 'Description of the resource',
  })
  public description: string;

  @ApiProperty({
    type: String,
    example: 'active',
    description: 'Current status',
    enum: ['active', 'inactive'],
  })
  public status: string;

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

**Patterns**:
- Use `@ApiProperty()` (not optional) for all fields
- Explicitly specify `type` (even for primitives)
- Include `example` and `description`
- Use `public` modifier
- Name ends with `Result`
- Matches the domain interface from service
- Use `enum` for string literal unions

### ReadMany Response DTO

For list/collection endpoints (GET /resource).

```typescript
import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
} from '../../../dto/responses';

import { ModuleNameReadManyQueryDTO } from './request.dto';

export class ModuleNameReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameReadManyQueryDTO,
    description: 'The query parameters used for this request',
  })
  public query: ModuleNameReadManyQueryDTO;

  @ApiProperty({
    type: Number,
    description: 'Total count of matching results',
    example: 42,
  })
  public total: number;

  @ApiProperty({
    type: [ModuleNameResult],
    description: 'Array of results',
  })
  public results: ModuleNameResult[];
}
```

**Patterns**:
- Extend `BaseReadManyResponseDTO`
- Constructor: `super()`, set `operation`, then `Object.assign()`
- Set `this.operation` to `'moduleName.operation'` (dot notation)
- Include `query` property (helps frontend with pagination/filtering)
- Include `total` property (total count of matching records)
- Include `results` property (array of result objects)
- Use array type notation: `type: [ClassName]`

### ReadOne Response DTO

For single resource endpoints (GET /resource/:id).

```typescript
import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadOneResponseDTO,
} from '../../../dto/responses';

export class ModuleNameReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameResult,
    description: 'The requested resource',
  })
  public result: ModuleNameResult;
}
```

**Patterns**:
- Extend `BaseReadOneResponseDTO`
- Constructor: `super()`, set `operation`, then `Object.assign()`
- Set `this.operation` to `'moduleName.operation'`
- Include `result` property (single result object, not array)

### Create/Update Response DTO

For POST, PUT, PATCH operations.

```typescript
import { ApiProperty } from '@nestjs/swagger';

import { BaseResponseDTO } from '../../../dto/responses';

export class ModuleNameCreateOneResponseDTO extends BaseResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.createOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameResult,
    description: 'The created resource',
  })
  public result: ModuleNameResult;
}

export class ModuleNameUpdateOneResponseDTO extends BaseResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.updateOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameResult,
    description: 'The updated resource',
  })
  public result: ModuleNameResult;
}
```

### Delete Response DTO

For DELETE operations.

```typescript
import { ApiProperty } from '@nestjs/swagger';

import { BaseResponseDTO } from '../../../dto/responses';

export class ModuleNameDeleteOneResponseDTO extends BaseResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'moduleName.deleteOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: ModuleNameResult,
    description: 'The deleted resource',
  })
  public result: ModuleNameResult;
}
```

## Constructor Pattern

All DTOs follow this constructor pattern:

```typescript
constructor(value: any) {
  super(value);                        // If extending base class
  this.operation = 'module.operation'; // For response DTOs
  Object.assign(this, value);          // Always last
}
```

**Order matters**:
1. Call `super(value)` first (if extending a base class)
2. Set any default properties (like `operation`)
3. Call `Object.assign(this, value)` last (to override defaults)

## Nested Objects

### Nested Request DTO

```typescript
export class AddressDTO {
  @ApiProperty({
    type: String,
    example: '123 Main St',
  })
  @IsString()
  public street: string;

  @ApiProperty({
    type: String,
    example: 'Springfield',
  })
  @IsString()
  public city: string;
}

export class UserCreateOneBodyDTO {
  @ApiProperty({
    type: String,
    example: 'John Doe',
  })
  @IsString()
  public name: string;

  @ApiProperty({
    type: AddressDTO,
  })
  @ValidateNested()
  @Type(() => AddressDTO)
  public address: AddressDTO;
}
```

**Patterns**:
- Use `@ValidateNested()` for nested objects
- Use `@Type(() => NestedDTO)` to enable transformation
- Define nested class above the parent class in same file

### Nested Response

```typescript
export class AddressResult {
  @ApiProperty({ type: String, example: '123 Main St' })
  public street: string;

  @ApiProperty({ type: String, example: 'Springfield' })
  public city: string;
}

export class UserResult {
  @ApiProperty({ type: String, example: 'user-123' })
  public id: string;

  @ApiProperty({ type: String, example: 'John Doe' })
  public name: string;

  @ApiProperty({ type: AddressResult })
  public address: AddressResult;
}
```

## Array Properties

### Request with Array

```typescript
export class ModuleNameCreateManyBodyDTO {
  @ApiProperty({
    type: [String],
    description: 'Array of names',
    example: ['name1', 'name2'],
  })
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  public names: string[];
}
```

**Patterns**:
- Use `type: [Type]` notation
- Use `@IsArray()` validator
- Use `{ each: true }` option to validate array elements
- Use `@ArrayMinSize()` and `@ArrayMaxSize()` for length constraints

### Response with Array

```typescript
export class ModuleNameResult {
  @ApiProperty({
    type: [String],
    description: 'Array of tags',
    example: ['tag1', 'tag2'],
  })
  public tags: string[];
}
```

## Enum Properties

### Request with Enum

```typescript
export enum Status {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  PENDING = 'pending',
}

export class ModuleNameUpdateBodyDTO {
  @ApiProperty({
    enum: Status,
    description: 'Status of the resource',
    example: Status.ACTIVE,
  })
  @IsEnum(Status)
  public status: Status;
}
```

### Response with Enum

```typescript
export class ModuleNameResult {
  @ApiProperty({
    enum: Status,
    description: 'Current status',
    example: Status.ACTIVE,
  })
  public status: Status;
}
```

## Pagination and Filtering

### Base Query DTO

The `BaseReadManyQueryDTO` provides standard pagination and sorting:

```typescript
// Provided by framework
export class BaseReadManyQueryDTO {
  @ApiPropertyOptional({ type: Number, example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  public skip?: number = 0;

  @ApiPropertyOptional({ type: Number, example: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  public limit?: number = 10;

  @ApiPropertyOptional({ type: String, example: 'createdAt' })
  @IsOptional()
  @IsString()
  public sortKey?: string = 'createdAt';

  @ApiPropertyOptional({ type: String, example: 'DESC', enum: ['ASC', 'DESC'] })
  @IsOptional()
  @IsString()
  public sortValue?: string = 'DESC';

  public get filter(): FilterQuery<any> {
    return {};
  }
}
```

### Extending with Custom Filters

```typescript
export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Search by email',
    example: 'user@example.com',
  })
  @IsOptional()
  @IsEmail()
  public email?: string;

  @ApiPropertyOptional({
    description: 'Filter by role',
    example: 'admin',
    enum: ['admin', 'user', 'guest'],
  })
  @IsOptional()
  @IsEnum(['admin', 'user', 'guest'])
  public role?: string;

  public get filter(): FilterQuery<any> {
    const filter: FilterQuery<any> = super.filter;

    if (this.email) {
      filter.email = { $regex: this.email, $options: 'i' };
    }

    if (this.role) {
      filter.role = this.role;
    }

    return filter;
  }
}
```

## Usage in Controllers

### Request DTO Usage

```typescript
@Get()
@ApiQuery({ type: ModuleNameReadManyQueryDTO })
@ApiOkResponse({ type: ModuleNameReadManyResponseDTO })
async readMany(
  @Req() req: BaseRequest,
  @Query() query: ModuleNameReadManyQueryDTO,
): Promise<ModuleNameReadManyResponseDTO> {
  const { total, results } = await this.service.readMany({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
    filter: query.filter,  // Use the filter getter
    skip: query.skip,
    limit: query.limit,
    sortKey: query.sortKey,
    sortValue: query.sortValue,
  });

  // Pass query to response DTO
  return new ModuleNameReadManyResponseDTO({
    query,
    total,
    results,
  });
}
```

### Response DTO Usage

```typescript
@Post()
@ApiBody({ type: ModuleNameCreateOneBodyDTO })
@ApiOkResponse({ type: ModuleNameCreateOneResponseDTO })
async createOne(
  @Req() req: BaseRequest,
  @Body() body: ModuleNameCreateOneBodyDTO,
): Promise<ModuleNameCreateOneResponseDTO> {
  const result = await this.service.createOne({
    user: req.user,
    requestId: req.requestId,
    userId: req.user?._id,
    name: body.name,
    description: body.description,
  });

  // Always instantiate the DTO class
  return new ModuleNameCreateOneResponseDTO({ result });
}
```

## Import Organization

Organize imports in this order:

```typescript
// 1. Swagger decorators
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// 2. Class validators
import { IsString, IsOptional, IsEmail, MinLength } from 'class-validator';

// 3. Class transformer
import { Type } from 'class-transformer';

// 4. Database types (if needed)
import { FilterQuery } from 'mongoose';

// 5. Base DTOs
import { BaseReadManyQueryDTO } from '../../../dto/requests';
import { BaseReadManyResponseDTO } from '../../../dto/responses';

// 6. Local DTOs (for nesting)
import { ModuleNameReadManyQueryDTO } from './request.dto';
```

Add blank lines between import groups.

## Best Practices

### Do
- ✅ Extend base DTO classes when available
- ✅ Use `@ApiProperty()` for required fields
- ✅ Use `@ApiPropertyOptional()` for optional fields
- ✅ Include `description` and `example` for all properties
- ✅ Use class-validator decorators for validation
- ✅ Use `public` modifier for all properties
- ✅ Implement `filter` getter in query DTOs
- ✅ Set `this.operation` in response DTO constructors
- ✅ Pass `query` to `readMany` response DTOs
- ✅ Use explicit `type` in API decorators
- ✅ Use `Type` transformer for numbers, dates, booleans
- ✅ Use `@IsOptional()` before other validators for optional fields
- ✅ Instantiate DTO classes in controllers (don't return plain objects)

### Don't
- ❌ Don't forget constructor with `Object.assign()`
- ❌ Don't skip Swagger decorators
- ❌ Don't use `any` type in DTO properties
- ❌ Don't forget to set `this.operation` in response DTOs
- ❌ Don't return plain objects (always instantiate DTO class)
- ❌ Don't mix request and response DTOs in same file
- ❌ Don't forget validation decorators
- ❌ Don't skip examples in API decorators
- ❌ Don't use `@IsOptional()` after other validators (always first)

## Operation Naming

Response DTOs should set the `operation` field using dot notation with camelCase:

```typescript
this.operation = 'moduleName.operationName';
```

**Examples**:
- `'integration.readMany'`
- `'integration.readOne'`
- `'user.createOne'`
- `'order.updateOne'`
- `'payment.deleteOne'`

Format: `{domain}.{action}`

## Related Documentation

- **Controller patterns**: See `controller.md`
- **Service patterns**: See `service.md`
- **Error patterns**: See `error.md`
- **Module structure**: See `module.md`
