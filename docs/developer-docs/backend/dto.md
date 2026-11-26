# DTO (Data Transfer Object) Standards

DTOs define the shape of data sent to and received from API endpoints. They provide type safety, validation, and Swagger documentation.

## Core Principles

**Separate request and response DTOs**
Request DTOs handle input validation. Response DTOs shape output and generate Swagger docs.

**Always use class instances**
Controllers must return `new ResponseDTO()`, not plain objects. Swagger documentation depends on this.

**Extend base classes**
Query DTOs for list endpoints extend `BaseReadManyQueryDTO` (`backend/src/common/dto/requests.ts`). Response DTOs extend `BaseCreateOneResponseDTO`, `BaseReadOneResponseDTO`, `BaseReadManyResponseDTO`, or `BaseUpdateOneResponseDTO` (`backend/src/common/dto/responses.ts`).

**Validation and documentation together**
Combine `class-validator` decorators with `@ApiProperty` decorators on every field.

## File Structure

```
module-name/
├── dto/
│   ├── request.dto.ts    # Query and body DTOs
│   └── response.dto.ts   # Response DTOs and result classes
```

## Validation Pipe

One global `ValidationPipe` (`backend/src/common/dto/validation-pipe.ts`) runs on every request with `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`. A query or body parameter that the DTO doesn't declare with a `class-validator` decorator is rejected with a 400 that names it ("property X should not exist"), instead of being silently dropped.

## Request DTOs

### Base Query DTO

`BaseReadManyQueryDTO` provides the filters, sorting, and pagination every list endpoint accepts:

| Field | Notes |
|---|---|
| `inIds`, `ninIds` | UUID arrays |
| `skip` | default 0 |
| `limit` | default 10, 1 to 100 |
| `sortKey` | the property to sort on |
| `sortValue` | `asc`, `ascending`, `1`, `desc`, `descending`, or `-1`. The `@ToSort()` transform (`backend/src/common/dto/transforms.ts`) converts it to `1` or `-1` before it reaches the service, and rejects anything else with a 400. |
| `createdAtFrom`, `createdAtTo`, `updatedAtFrom`, `updatedAtTo` | dates, converted by `@ToDate()` |

A module with no extra filters declares an empty subclass, as `backend/src/v1/user/dto/request.dto.ts` does:

```typescript
export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {}
```

### Query Parameters (GET Requests)

For filtering, pagination, and sorting in list endpoints. Query parameters are passed to services, which apply them to TypeORM query builders.

**Foreign Key and Finite Field Filtering Pattern**

For foreign key fields (UUIDs) and finite fields (enums, statuses, domains), use the `in{Field}s` and `nin{Field}s` pattern to allow filtering by multiple values:

- `in{Field}s`: Include records where the field matches ANY value in the array (SQL `IN`)
- `nin{Field}s`: Exclude records where the field matches ANY value in the array (SQL `NOT IN`)

Field naming conventions:
- Foreign keys: `inUserIds`, `ninUserIds`, `inUserIntegrationIds`, `ninUserIntegrationIds`
- Finite values: `inIntegrationDomains`, `ninIntegrationDomains`, `inStatuses`, `ninStatuses`

**Example with foreign keys and finite fields** (excerpt of `backend/src/v1/user-integration-content/dto/request.dto.ts`):

```typescript
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class UserIntegrationContentReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'User IDs to include in the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIds?: string[];

  @ApiPropertyOptional({
    description: 'User IDs to exclude from the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIds?: string[];

  // ... inUserIntegrationIds, ninUserIntegrationIds,
  // inIntegrationDomains, ninIntegrationDomains,
  // inExternalIds, ninExternalIds
}
```

### Body Parameters (POST/PUT/PATCH Requests)

For create and update operations. This is `UserCreateOneBodyDTO` (`backend/src/v1/user/dto/request.dto.ts`):

```typescript
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEmail, IsOptional, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class UserCreateOneBodyDTO {
  @ApiPropertyOptional({
    type: String,
    description: 'User full name',
    example: 'John Doe',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: String,
    description: 'User email address',
    example: 'test@test.com',
  })
  @IsEmail()
  @Transform((prop) => prop.value.trim().toLowerCase())
  public email: string;

  @ApiProperty({
    type: String,
    description: 'User password (minimum 8 characters)',
    example: 'password123',
  })
  @IsString()
  @MinLength(8)
  public password: string;
}
```

## Response DTOs

### Base Response Shape

Every response DTO extends `BaseResponseDTO`, which adds `requestId`, `duration`, `timestamp` (filled in by `ResponseInterceptor`), and `operation`. Single-result DTOs (`BaseCreateOneResponseDTO`, `BaseReadOneResponseDTO`, `BaseUpdateOneResponseDTO`) have a `result` field. `BaseReadManyResponseDTO` has `query`, `pagination: { total }`, and `results`:

```json
{
  "requestId": "...",
  "duration": 12,
  "timestamp": "...",
  "operation": "apiKey.readMany",
  "query": { "skip": 0, "limit": 10 },
  "pagination": { "total": 42 },
  "results": []
}
```

The base constructors call `Object.assign(this, value)`, so a subclass constructor only needs `super(value)` and the `operation` name.

### Result Class

Defines the shape of a single domain object. Matches the service's domain interface. This is `ApiKeyResult` (`backend/src/v1/api-key/dto/response.dto.ts`):

```typescript
import { ApiProperty } from '@nestjs/swagger';

export class ApiKeyResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, nullable: true })
  public name: string | null;

  @ApiProperty({
    type: String,
    example: '########-####-####-####-fa68b1952fbe',
    description:
      'Masked key - only the last segment is ever shown after creation.',
  })
  public maskedKey: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}
```

### List Response (ReadMany)

```typescript
import { ApiProperty } from '@nestjs/swagger';

import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

export class ApiKeyReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'apiKey.readMany';  // Dot notation
  }

  @ApiProperty({ type: [ApiKeyResult] })  // Array notation
  public results: ApiKeyResult[];
}
```

The controller builds it with the pagination object:

```typescript
return new ApiKeyReadManyResponseDTO({
  query,
  pagination: { total },
  results,
});
```

### Single Response (ReadOne)

```typescript
import { ApiProperty } from '@nestjs/swagger';

import { BaseReadOneResponseDTO } from '../../../common/dto/responses';

export class ApiKeyReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'apiKey.readOne';
  }

  @ApiProperty({ type: ApiKeyResult })
  public result: ApiKeyResult;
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

**Don't return plain objects**

Controllers must return instantiated DTO classes.

```typescript
// Bad - plain object
@Get()
async readMany(@Req() req: BaseRequest, @Query() query: ApiKeyReadManyQueryDTO) {
  const keys = await this.apiKeyService.readMany({ userId: req.user.id, ...query });
  return { keys };  // Breaks Swagger!
}

// Good - instantiated DTO
@Get()
async readMany(@Req() req: BaseRequest, @Query() query: ApiKeyReadManyQueryDTO) {
  const { total, results } = await this.apiKeyService.readMany({
    userId: req.user.id,
    ...query,
  });
  return new ApiKeyReadManyResponseDTO({ query, pagination: { total }, results });
}
```

**Don't forget validation decorators**

Every field needs a `class-validator` decorator, even if it's only `@IsOptional()`. Because the validation pipe uses `forbidNonWhitelisted`, a field without one is treated as undeclared and every request that sends it gets a 400.

```typescript
// Bad - no validation, requests that send `name` are rejected
@ApiPropertyOptional()
public name?: string;

// Good - has validation
@ApiPropertyOptional()
@IsOptional()
@IsString()
public name?: string;
```

**Mark optional fields as optional in Swagger**

Use `@ApiPropertyOptional()` or `@ApiProperty({ required: false })` for optional fields. Both styles exist in the codebase (`UserCreateOneBodyDTO` uses the first, `ApiKeyCreateOneBodyDTO` the second); prefer `@ApiPropertyOptional()` in new code.

```typescript
// Bad - Swagger shows an optional field as required
@ApiProperty()
@IsOptional()
public name?: string;

// Good - optional field decorator
@ApiPropertyOptional()
@IsOptional()
public name?: string;
```

**Don't forget operation names**

Response DTOs need `this.operation` set in the constructor, in `resource.action` form (`apiKey.readMany`, `userIntegrationContent.readOne`).

```typescript
// Bad - no operation
constructor(value: any) {
  super(value);
}

// Good - operation set
constructor(value: any) {
  super(value);
  this.operation = 'apiKey.readMany';
}
```

**Add descriptions and examples where they help**

Give an `@ApiProperty` a `description` and `example` when the field name alone doesn't explain it (like `maskedKey` above). Many existing result fields only declare `type`.

**Other common mistakes:**
- Forgetting `public` modifier on properties
- Not extending the base classes (`BaseReadManyQueryDTO`, `BaseReadManyResponseDTO`, and the other response bases)
- Using underscore for result class names (`ApiKeyResult`, not `ApiKey_Result`)

## Service Layer Implementation

### Implementing in/nin Filters

When implementing `in`/`nin` filters in services, update both the input interface and the query builder logic. These excerpts are from `backend/src/v1/user-integration-content/user-integration-content.service.ts`.

**Service Input Interface:**

```typescript
export interface UserIntegrationContentReadManyInput extends BaseReadManyInput {
  inUserIds?: string[];
  ninUserIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  inIntegrationDomains?: string[];
  ninIntegrationDomains?: string[];
  inExternalIds?: string[];
  ninExternalIds?: string[];
}
```

**Query Builder Implementation:**

```typescript
const queryBuilder = this.contentRepository.createQueryBuilder('content');

// Apply base filters (inIds, ninIds, date ranges)
applyBaseReadManyFilters(queryBuilder, values);

// The controller always passes `user`, which overrides any client-supplied
// inUserIds. Internal callers that don't pass `user` can still filter by it.
if (values.user?.id) {
  queryBuilder.andWhere('content.userId = :scopedUserId', {
    scopedUserId: values.user.id,
  });
} else if (values.inUserIds?.length) {
  queryBuilder.andWhere('content.userId IN (:...inUserIds)', {
    inUserIds: values.inUserIds,
  });
}

// Foreign key filters - use IN/NOT IN for arrays

if (values.ninUserIds?.length) {
  queryBuilder.andWhere('content.userId NOT IN (:...ninUserIds)', {
    ninUserIds: values.ninUserIds,
  });
}

// Finite field filters work the same way
if (values.inExternalIds?.length) {
  queryBuilder.andWhere('content.externalId IN (:...inExternalIds)', {
    inExternalIds: values.inExternalIds,
  });
}

if (values.ninExternalIds?.length) {
  queryBuilder.andWhere(
    'content.externalId NOT IN (:...ninExternalIds)',
    {
      ninExternalIds: values.ninExternalIds,
    },
  );
}
```

**Controller Implementation:**

```typescript
@Get()
@UseGuards(AuthorizationGuard)
@ApiOkResponse({ type: UserIntegrationContentReadManyResponseDTO })
async readMany(
  @Req() req: BaseRequest,
  @Query() query: UserIntegrationContentReadManyQueryDTO,
): Promise<UserIntegrationContentReadManyResponseDTO> {
  const { total, results } =
    await this.userIntegrationContentService.readMany({
      user: req.user,
      inUserIds: query.inUserIds,
      ninUserIds: query.ninUserIds,
      inUserIntegrationIds: query.inUserIntegrationIds,
      ninUserIntegrationIds: query.ninUserIntegrationIds,
      inIntegrationDomains: query.inIntegrationDomains,
      ninIntegrationDomains: query.ninIntegrationDomains,
      inExternalIds: query.inExternalIds,
      ninExternalIds: query.ninExternalIds,
      inIds: query.inIds,
      ninIds: query.ninIds,
      skip: query.skip,
      limit: query.limit,
      sortKey: query.sortKey,
      sortValue: query.sortValue,
      createdAtFrom: query.createdAtFrom,
      createdAtTo: query.createdAtTo,
      updatedAtFrom: query.updatedAtFrom,
      updatedAtTo: query.updatedAtTo,
    });

  return new UserIntegrationContentReadManyResponseDTO({
    query: query,
    pagination: { total },
    results,
  });
}
```
