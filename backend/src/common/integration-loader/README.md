# IntegrationLoaderService

Automatically discovers, loads, and registers integrations from the `/src/integration` directory.

Each integration must export an `integration` function from its `src/main.ts` (or `src/main.js`), which returns an object containing a `manifest` (with domain, name, version, description, author, and controlFlow) and an `Integration` class.

---

## Usage Example

```typescript
@Injectable()
export class ExampleService {
  constructor(private readonly integrationLoader: IntegrationLoaderService) {}

  async doSomething() {
    // Register all integrations on startup
    await this.integrationLoader.registerAll(this);

    // Access a specific integration
    const helloWorldIntegration = this.integrationLoader.get('hello-world');

    if (helloWorldIntegration) {
      console.log(`Loaded integration: ${helloWorldIntegration.manifest.name}`);
      console.log(`Version: ${helloWorldIntegration.manifest.version}`);
      console.log(`Domain: ${helloWorldIntegration.manifest.domain}`);
    }
  }
}
```
