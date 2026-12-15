# Controller Standards

Controllers handle HTTP requests. They validate input, call services, transform errors to HTTP exceptions, and return response DTOs. Keep them thin - business logic belongs in services.

## Core Principles

**Automatic observability**
Global interceptors handle tracing, metrics, and response enrichment. No manual instrumentation needed in controllers.

**Controllers are thin**
Validate input → call service → handle errors → return DTO. No business logic.

**Always use DTOs**
Return instantiated DTO classes, not plain objects. TypeScript validation and Swagger docs depend on this.

**Scope every call to the caller**
Guarded controllers check the grant with `@HasGrantResource` on the class and `@HasGrantAction` on each method, and pass `callerOf(req)` to every service call. The grant check decides whether the caller may call the method at all; the service's recipe decides which rows they reach (see [Permission Recipes](./permission-recipes.md)). `grant.coverage.spec.ts` fails for a controller with neither a grant nor `@GrantPublic('why')`.

**Transform service errors to HTTP exceptions**
Catch custom service errors and convert to appropriate HTTP exceptions (NotFoundException, BadRequestException, etc).

## Automatic Observability

Global interceptors run on every request, in this order (configured in `main.ts`):

**1. ContextInterceptor** - Stores requestId, userId, traceId, spanId in AsyncLocalStorage
**2. TracingInterceptor** - Extracts OpenTelemetry trace context (only when `TRACING_ENABLED` is set)
**3. MetricsInterceptor** - Records HTTP metrics (rate, duration, errors) (only when `METRICS_ENABLED` is set)
**4. ResponseInterceptor** - Adds requestId, duration, timestamp to responses

Controllers don't need any metrics or tracing code. Call services and return DTOs.

## Basic Structure

This is an excerpt of `backend/src/v1/api-key/api-key.controller.ts`:

```typescript
@ApiTags('API Key')
@UseGuards(AuthorizationGuard)
@HasGrantResource('apiKey')
@Controller({
  version: '1',
  path: 'api-key',
})
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Post()
  @ApiBody({ type: ApiKeyCreateOneBodyDTO })
  @ApiCreatedResponse({ type: ApiKeyCreateOneResponseDTO })
  @HasGrantAction('createOne')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: ApiKeyCreateOneBodyDTO,
  ): Promise<ApiKeyCreateOneResponseDTO> {
    const result = await this.apiKeyService.createOne({
      caller: callerOf(req),
      name: body.name,
    });

    return new ApiKeyCreateOneResponseDTO({ result });
  }

  @Get()
  @ApiOkResponse({ type: ApiKeyReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: ApiKeyReadManyQueryDTO,
  ): Promise<ApiKeyReadManyResponseDTO> {
    const { total, results } = await this.apiKeyService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new ApiKeyReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: ApiKeyReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<ApiKeyReadOneResponseDTO> {
    try {
      const result = await this.apiKeyService.readOne(callerOf(req), id);
      return new ApiKeyReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof ApiKeyNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('deleteOne')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.apiKeyService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof ApiKeyNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
```

Conventions this shows:

- **Path**: singular, kebab-case resource name (`'api-key'`, `'user'`, `'user-integration-content'`), with `version: '1'`, so routes are `/v1/api-key`.
- **Method names**: `createOne`, `readMany`, `readOne`, `updateOne`, `deleteOne`.
- **DTO names**: `{Resource}CreateOneBodyDTO`, `{Resource}UpdateOneBodyDTO`, `{Resource}ReadManyQueryDTO`, and `{Resource}{Operation}ResponseDTO` (see [DTO Standards](./dto.md)).
- **List responses**: `readMany` returns `{ query, pagination: { total }, results }`.
- **Status codes**: `POST` uses `@ApiCreatedResponse` (201). `DELETE` that returns nothing uses `@HttpCode(HttpStatus.NO_CONTENT)` with `@ApiNoContentResponse()`.

## Authentication

Put `@UseGuards(AuthorizationGuard)` (from `backend/src/common/auth/authorization.guard.ts`) on the class, or on each method when some routes are public (for example `UserSessionController`, where `POST /v1/user-session` is the login route). The guard accepts a session cookie or an API key, sets `req.user`, and loads the caller's grants once for the request. Type the request as `BaseRequest` (`backend/src/common/dto/requests.ts`) and pass `callerOf(req)` to the service, so the service can scope its queries to the caller. See [Authorization Standards](./authorization.md) for how the guard works.

## Error Handling

Wrap service calls in try-catch and convert custom errors to HTTP exceptions.

```typescript
try {
  const result = await this.apiKeyService.readOne(callerOf(req), id);
  return new ApiKeyReadOneResponseDTO({ result });
} catch (error) {
  // Convert known service errors to HTTP exceptions
  if (error instanceof ApiKeyNotFoundError) {
    throw new NotFoundException(error.message);
  }
  // Unknown errors propagate as 500 Internal Server Error
  throw error;
}
```

Common HTTP exceptions:
- `NotFoundException` (404) - Resource not found
- `BadRequestException` (400) - Invalid input
- `UnauthorizedException` (401) - Authentication required
- `ForbiddenException` (403) - Permission denied
- `ConflictException` (409) - Resource conflict (duplicate)

## Binary Responses

For files, images, or other binary data, use `@Res()` and send directly. This is `IntegrationController.readOneIcon` (`backend/src/v1/integration/integration.controller.ts`):

```typescript
@Get(':domain/icon.png')
async readOneIcon(
  @Param('domain') domain: string,
  @Res() res: Response,
): Promise<void> {
  try {
    const iconBuffer = await this.integrationService.readOneIcon({
      domain: domain,
    });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(iconBuffer);
  } catch (error) {
    if (error instanceof IntegrationIconNotFoundError) {
      throw new NotFoundException(error.message);
    }
    throw error;
  }
}
```

## Streaming Responses (SSE)

Server-sent event endpoints also use `@Res()`, because they write the response incrementally instead of returning one DTO. `GET /v1/search/rag` and `GET /v1/search/agent` (`backend/src/v1/search/search.controller.ts`) open the stream with a shared helper and then write `data:` frames:

```typescript
private startSse(res: Response): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

// ...
res.write(`data: ${JSON.stringify({ type: 'chunk', text })}\n\n`);
```

Throw HTTP exceptions (404, 400) before calling `startSse`. Once the stream is open, report errors as an `{ type: 'error', message }` event instead.

## Swagger Documentation

All endpoints need Swagger decorators for API documentation.

```typescript
@ApiTags('API Key')  // Groups endpoints in Swagger UI
@Controller({ version: '1', path: 'api-key' })

@Get(':id')
@ApiOkResponse({ type: ApiKeyReadOneResponseDTO })

@Post()
@ApiBody({ type: ApiKeyCreateOneBodyDTO })
@ApiCreatedResponse({ type: ApiKeyCreateOneResponseDTO })

@Delete(':id')
@ApiNoContentResponse()
```

Use `@ApiParam({ name: 'id', type: String, description: '...' })` when a path parameter needs a description.

## Anti-Patterns

**Don't put business logic in controllers**
Controllers orchestrate, services contain logic.
```typescript
// Bad - business logic in controller
@Post()
async createOne(@Req() req: BaseRequest, @Body() body: ApiKeyCreateOneBodyDTO) {
  // Key generation, hashing, database writes...
  // All of this belongs in a service!
  const rawKey = randomUUID();
  const entity = await this.apiKeyRepository.save({
    caller: callerOf(req),
    keyHash: hashApiKey(rawKey),
  });
  return entity;
}

// Good - delegate to service
@Post()
async createOne(@Req() req: BaseRequest, @Body() body: ApiKeyCreateOneBodyDTO) {
  const result = await this.apiKeyService.createOne({
    caller: callerOf(req),
    name: body.name,
  });
  return new ApiKeyCreateOneResponseDTO({ result });
}
```

**Don't return plain objects**
Always return instantiated DTO classes.
```typescript
// Bad - plain object
@Get(':id')
async readOne(@Req() req: BaseRequest, @Param('id') id: string) {
  const apiKey = await this.apiKeyService.readOne(callerOf(req), id);
  return { apiKey };  // Plain object - breaks Swagger
}

// Good - instantiated DTO
@Get(':id')
async readOne(@Req() req: BaseRequest, @Param('id') id: string) {
  const result = await this.apiKeyService.readOne(callerOf(req), id);
  return new ApiKeyReadOneResponseDTO({ result });
}
```

**Don't skip error handling**
Catch custom service errors and convert to HTTP exceptions.
```typescript
// Bad - no error handling
@Get(':id')
async readOne(@Req() req: BaseRequest, @Param('id') id: string) {
  const result = await this.apiKeyService.readOne(callerOf(req), id);
  return new ApiKeyReadOneResponseDTO({ result });
  // ApiKeyNotFoundError becomes 500 instead of 404!
}
```

**Don't use @Res() for JSON responses**
Use it only for binary data and SSE streams. JSON responses should return DTOs.
```typescript
// Bad - manual response
@Get(':id')
async readOne(@Req() req: BaseRequest, @Param('id') id: string, @Res() res: Response) {
  const apiKey = await this.apiKeyService.readOne(callerOf(req), id);
  res.json(apiKey);  // Bypasses response interceptor!
}
```

**Don't ignore the caller**
A guarded route that calls a service without `callerOf(req)`, or passes a `systemCaller` instead, skips the recipe and can let any logged-in user read or change other users' data. The permission suite's enforcement spec refuses a controller calling a `system` or `internal` method without a listed reason.

**Other common mistakes:**
- Forgetting Swagger decorators (`@ApiOkResponse`, `@ApiCreatedResponse`, etc.)
- Not versioning controllers. `version: '1'` is required for `/v1` resources. The exceptions are routes whose paths are fixed by an outside spec or tool: `OauthFlowController` (`.well-known/*`, `/register`, `/oauth/*`), `McpHttpController` (`/mcp`), and `HealthController` (`/health`).
- Using generic names (`@ApiTags('API')` instead of `@ApiTags('API Key')`)
- Forgetting `@ApiTags()` at class level
