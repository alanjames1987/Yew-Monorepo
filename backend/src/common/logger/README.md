# CustomLoggerService

Structured logging service that sends logs to both Loki and Datadog with consistent formatting.

## Usage

```typescript
@Injectable()
export class ExampleService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  async doSomething() {
    const context = {
      module: 'ExampleService',
      method: 'doSomething',
      ...this.contextService.getLoggingContext(),
    };

    // Info logging
    this.logger.logWithContext('Operation started', context);

    // Error logging
    this.logger.errorWithContext('Operation failed', error.stack, context);

    // Warning logging
    this.logger.warnWithContext('Something unusual happened', context);
  }
}
```

All logs include timestamp, level, and correlation IDs automatically.
