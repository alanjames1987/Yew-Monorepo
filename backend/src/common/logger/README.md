# CustomLoggerService

Structured logging service. Each log is written to the console and, when `LOKI_URL` is set, pushed to Loki. Logging is off unless `LOGGING_ENABLED=true`.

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

    // Debug logging
    this.logger.debugWithContext('Extra detail', context);
  }
}
```

All logs include timestamp, level, and correlation IDs automatically.
