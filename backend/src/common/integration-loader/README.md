# IntegrationLoaderService

Discovers and loads integrations from `src/integration/` when the module initializes (`onModuleInit`).

For each directory except `_base`, it imports `src/main.ts` (or the compiled `src/main.js`) and calls the exported `integration` function. That function returns an object with a `manifest` and an `Integration` class. Directories without an entry file, or whose entry has no `integration` function, are skipped with a warning. Loaded integrations are keyed by the manifest's `domain`.

## The Manifest

Each integration keeps its manifest in `manifest.json` at its root, and `src/main.ts` imports it:

```typescript
import manifest from '../manifest.json';

export const integration = () => {
  return {
    manifest,
    Integration: HelloWorldIntegration,
  };
};
```

The `IntegrationManifest` fields:

| Field | Required | What it is |
|---|---|---|
| `manifest` | Yes | Manifest format version |
| `domain` | Yes | Unique key the integration is registered under |
| `name` | Yes | Display name |
| `version` | Yes | Integration version |
| `description` | Yes | Short description |
| `author` | Yes | Author |
| `controlFlow` | Yes | Field schema for setting up a user integration |
| `configFlow` | No | Field schema for the integration-type config, such as Gmail's OAuth client ID and secret |
| `authType` | No | `oauth` or `credentials` (the default); OAuth integrations need an externally reachable redirect URL |
| `credentials` | No | Credential fields, each with optional `type`, `required`, `default` and `description` |
| `display` | No | How search results open: `external` (the default) links to `content.source`, `internal` opens the content in Canknowpy's own view |
| `notice` | No | A `{ title, message? }` note the frontend shows when someone adds or views the integration |

## Usage

```typescript
@Injectable()
export class ExampleService {
  constructor(private readonly integrationLoader: IntegrationLoaderService) {}

  doSomething() {
    // All loaded integrations, keyed by domain
    const all = this.integrationLoader.getAll();

    // One integration by domain
    const helloWorld = this.integrationLoader.get('hello-world');

    if (helloWorld) {
      console.log(`Loaded integration: ${helloWorld.manifest.name}`);
      console.log(`Version: ${helloWorld.manifest.version}`);
    }

    // Just the controlFlow, without logging (for hot read paths)
    const controlFlow = this.integrationLoader.getControlFlow('hello-world');
  }
}
```
