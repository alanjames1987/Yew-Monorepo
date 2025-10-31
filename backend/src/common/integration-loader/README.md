# IntegrationLoaderService

Automatically discovers, loads, and registers integrations from the `/src/integration` directory.

Each integration must export a `plugin` object from its compiled `dist/main.js`, defining its name, version, and registration logic.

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
    const helloWorld = this.integrationLoader.get('hello-world');

    if (helloWorld) {
      console.log(`Loaded integration: ${helloWorld.name}`);
    }
  }
}
```
