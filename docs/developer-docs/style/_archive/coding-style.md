# Coding Style Guide

This document defines the coding style standards for the Canknowpy backend codebase.

## General Rules

### Always Use Curly Braces

All control structures (if, for, while, etc.) must use curly braces, even for single-line statements.

```typescript
// Bad - no curly braces
if (condition) doSomething();
if (!entity) return;

// Good - always use curly braces
if (condition) {
  doSomething();
}

if (!entity) {
  return;
}
```

### Always Use Curly Braces for Arrow Functions

Arrow functions must always use curly braces and explicit `return` statements, even for single-expression functions.

```typescript
// Bad - implicit return without curly braces
const subjectHeader = headers.find(
  (h: any) => h.name.toLowerCase() === 'subject'
);

const doubled = numbers.map(n => n * 2);

const isActive = items.filter(item => item.status === 'active');

// Good - always use curly braces and explicit return
const subjectHeader = headers.find((h: any) => {
  return h.name.toLowerCase() === 'subject';
});

const doubled = numbers.map((n) => {
  return n * 2;
});

const isActive = items.filter((item) => {
  return item.status === 'active';
});
```

**Rationale:** Explicit curly braces and return statements make code more consistent, easier to debug, and simpler to extend when additional logic is needed.

### One Operation Per Line

Perform only one operation per line. Do not chain multiple operations or mutations on a single line.

```typescript
// Bad - multiple operations on one line
const result = await doSomething(value).then(transform).catch(handleError);
const x = y = z = 0;

// Good - one operation per line
const tempResult = await doSomething(value);
const transformedResult = tempResult.then(transform);
const result = transformedResult.catch(handleError);

// For variable declarations, separate them
const x = 0;
const y = 0;
const z = 0;
```

### Use Descriptive Variable Names

Always use clear, descriptive variable names. Avoid abbreviations and short names.

```typescript
// Bad - abbreviated variable names
for (const dir of directories) {
  const mod = require(path);
  const fn = mod.handler;
}

// Good - descriptive variable names
for (const directory of directories) {
  const module = require(path);
  const handler = module.handler;
}

// Exception: Common conventions
// - i, j, k for simple loop counters (when the context is obvious)
// - err/error for error handling
// - req/res in Express middleware (industry standard)
// - app in Express (industry standard)
```

## Additional Style Rules

### Imports

Group imports in the following order:
1. Node.js built-in modules
2. External packages
3. Internal modules (starting with '../' or './')
4. Empty line between groups

```typescript
import { join } from 'path';
import { readdirSync, statSync, existsSync } from 'fs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';
import { ContextService } from '../context/context.service';
```

### Naming Conventions

- **Classes**: PascalCase (e.g., `IntegrationLoaderService`)
- **Interfaces**: PascalCase (e.g., `Integration`)
- **Methods**: camelCase (e.g., `loadIntegrations`)
- **Variables**: camelCase (e.g., `integrationRoot`)
- **Constants**: SCREAMING_SNAKE_CASE (e.g., `ERROR_CODES`)
- **Files**: kebab-case (e.g., `integration-loader.service.ts`)

### TypeScript

- Use explicit return types on all public methods
- Use `readonly` for service dependencies in constructors
- Prefer `interface` over `type` for object shapes
- Use `const` by default, only use `let` when reassignment is necessary

## Service Patterns

### Context Service Usage

All services must inject `ContextService` and use it to automatically include requestId, userId, traceId, and spanId in logging contexts.

```typescript
import { Injectable } from '@nestjs/common';
import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';
import { ContextService } from '../context/context.service';

@Injectable()
export class ExampleService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracing: CustomTracingService,
    private readonly contextService: ContextService,
  ) {}

  async someMethod() {
    const context = {
      module: ExampleService.name,
      method: 'someMethod',
      ...this.contextService.getLoggingContext(), // Gets requestId, userId, traceId, spanId
    };

    this.logger.logWithContext('Starting operation', context);
    // ... rest of method
  }
}
```

### Logging Standards

Follow the patterns defined in [docs/observability/log.md](./observability/log.md):
- Always include module and method in context
- Use `...this.contextService.getLoggingContext()` for automatic request context
- Log method start, completion, and errors
- Don't log the same error twice

### Tracing Standards

Follow the patterns defined in [docs/observability/trace.md](./observability/trace.md):
- Use `CustomTracingService.traceAsync()` for business operations
- Add meaningful attributes to spans
- Don't trace trivial operations (HTTP and database are automatic)

### Error Handling Standards

Follow the patterns defined in [docs/observability/error.md](./observability/error.md):
- Services throw custom errors
- Controllers convert custom errors to HTTP exceptions
- Use error codes with dot notation
