# ContextService

Provides request-scoped context using AsyncLocalStorage. Eliminates the need to pass `requestId`, `userId`, `traceId`, and `spanId` through every function call.

## Usage

```typescript
@Injectable()
export class ExampleService {
  constructor(private readonly contextService: ContextService) {}

  async doSomething() {
    // Get individual values
    const requestId = this.contextService.getRequestId();
    const userId = this.contextService.getUserId();

    // Or get all context for logging
    const context = {
      module: 'ExampleService',
      method: 'doSomething',
      ...this.contextService.getLoggingContext(),
    };
  }
}
```

Context is automatically populated by `ContextInterceptor` at the start of each HTTP request.
