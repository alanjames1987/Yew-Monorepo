<h1 align="center">

Yew Search Integrations

</h1>

## Integrations

Integrations are modular components that live inside src/integration/*.

The system is designed so that integrations can later be made fully modular and maintain their own `package.json`. For now the `package.json` is to keep track of the integrations dependencies, even if those dependencies ultimately come from the main `package.json`

### Registering

Integrations will register themselves with the system by exporting a `integration` function. This function returns an object containing the following.

```js
{
    manifest: {
        domain: String,
        name: String,
        version: String,
        description: String,
        author: String,
        controlFlow: Object,
    },
    Integration: Class,
}
```

The system will then use the `manifest` and the `Integration` class to register the plugin with the system.

## Future Plans

### Phase 1 - Development Mode (Monorepo)

**Goal**: We (the platform devs) write integrations in-repo, build/test them locally.

- Keep /src/integration/* as separate as possible but have the package management still be managed by the main `package.json`.
- Each integration exports an `integration` function that allows the integration to be registered with the system.
- The backend's IntegrationLoader is used to load in all integrations, allowing new integrations to be easily added without code system changes.

### Phase 2 - Integrations are Fully Modular

**Goal**: Each integration becomes a standalone npm package with its own dependencies, while still being developed in the monorepo.

- Each integration in `/src/integration/*` gets its own real `package.json` that declares its own dependencies.
- Use pnpm workspaces to manage the monorepo packages.
- Each integration can be built independently with its own build config and `dist/` output.

### Phase 3 - Integration Discovery by Convention

**Goal**: Introduce external plugin discovery sources:

- Internal registry (monorepo) → /src/integration/*
- External plugin directory → ~/.yew/plugins or /var/lib/yew/plugins
- The integration loader loader scans both locations

### Phase 4 - Uploaded Integrations (Runtime Installation)

**Goal**: Allow users to upload integrations

- Accept a .tgz or .zip containing a valid package.json and compiled dist/main.js.
- Extract it into a dedicated plugin directory, e.g. /var/lib/yew/plugins/my-awesome-integration.
- Run `pnpm install --prod --ignore-workspace` inside that directory to install its own dependencies.

> Note: We can do this with a Node child process (execa('pnpm', ['install', '--prod', '--ignore-workspace'], { cwd: pluginPath })).

The next time the app loads (or immediately via reload) the loader detects the uploaded integration and requires it.
