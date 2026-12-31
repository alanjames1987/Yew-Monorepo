# Integrations

Each directory here is one integration: a plugin that pulls content from an
outside system (a mailbox, a website, an FTP server) and returns it in Canknowpy's
common content shape. The guide to writing one is
[docs/developer-docs/integration/writing-integrations.md](../../../docs/developer-docs/integration/writing-integrations.md);
this file covers how the directory is laid out and loaded.

## Layout

```
integration/
  _base/        BaseIntegration and the shared types every integration uses
  _polling/     scheduling, the task queue, the task worker and result ingest
  <domain>/
    manifest.json   what the integration is and what the add form asks for
    icon.png        shown in the UI
    package.json    tracks the integration's dependencies (installed from backend/package.json)
    src/main.ts     the integration class and its `integration` export
    test/           unit tests; the backend's Jest only runs `*.spec.ts`
```

Integrations live in the backend's source tree and share its
`node_modules`. Each `package.json` lists what the integration uses, but
anything it imports must also be in `backend/package.json`.

## Loading

`IntegrationLoaderService`
(`backend/src/common/integration-loader/integration-loader.service.ts`) loads
every integration on boot:

1. It reads each directory under `integration/`, skipping `_base`. A
   directory with no `src/main.ts` (or compiled `src/main.js`) is logged and
   skipped, which is how `_polling` is passed over.
2. It imports the entry and calls its exported `integration()` function, which
   must return `{ manifest, Integration }`. A missing export, manifest or class
   is logged and the integration is skipped.
3. It reads `icon.png` into memory, if present.
4. It registers the result under `manifest.domain` (the directory name when
   `domain` is missing).

Every `main.ts` ends the same way:

```ts
export const integration = () => {
  return {
    manifest,
    Integration: TrelloIntegration,
  };
};
```

The task worker builds a fresh instance per task with
`IntegrationLoaderService.getInstance()`, passing the stored credentials
plus the reserved `__config`, `__syncState`, `__integrationConfig` and
`__forceRefetch` keys (see `_polling/README.md`).

## Manifest

The loader types the manifest as `IntegrationManifest`:

| Field | Required | What it is |
|---|---|---|
| `manifest` | yes | Manifest format version, `"1.0.0"` |
| `domain` | yes | Unique id, used in URLs, task ids and `user_integration.integrationDomain` |
| `name` | yes | Display name |
| `version` | yes | Integration version, stamped on every content row it writes |
| `description` | yes | Shown in Browse Integrations |
| `author` | yes | |
| `controlFlow` | yes | Array of field objects for the add/edit form; values are saved in `user_integration.credentials`. Field types and the `redacted` rule are in `_base/LANGUAGE.md` |
| `configFlow` | no | Array of field objects for the per-user, per-integration config modal (Gmail and Google Calendar use it for the Google OAuth client) |
| `authType` | no | `"oauth"` or `"credentials"` (default) |
| `credentials` | no | Map of credential keys to `{ type, required, default, description }`. `getCredentialWithManifestDefault()` reads `default` from here |
| `display` | no | `"external"` (default) opens `content.source` as a link; `"internal"` opens the content in Canknowpy's own panel (FTP, Hello World) |
| `notice` | no | `{ title, message }` shown when adding or viewing the integration (Hello World) |

Google Calendar's manifest also carries a `config` block with the default
for `maxFutureDays`, read by that integration itself.

An integration that needs something outside Canknowpy to run (the crawler's
headless browser) adds a static `checkAvailability()` to its class; see
`IntegrationAvailability` in `_base/main.ts`.

## Integrations

| Directory | Domain | Auth |
|---|---|---|
| `crawler/` | `crawler` | form fields |
| `ftp/` | `ftp` | form fields |
| `gmail/` | `gmail` | OAuth, client in `configFlow` |
| `google-calendar/` | `google-calendar` | OAuth, client in `configFlow` |
| `hello-world/` | `hello-world` | form fields (testing only) |
| `jellyfin/` | `jellyfin` | API key |
| `nextcloud-talk-password/` | `nextcloud-talk-password` | app password |
| `trello/` | `trello` | API key and token |

Each has its own README describing its task flow, external ids, sync state,
and how it handles updates and deletes.
