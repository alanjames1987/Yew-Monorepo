# Integration

This module is the read-only catalog of integration types: what Canknowpy can connect to, what each one asks for, and whether it can run on this install. It has no database table. Everything comes from the integration plugins in `backend/src/integration/`, loaded at boot by `IntegrationLoaderService` (`backend/src/common/integration-loader/`).

A user's actual connection to one of these (their Gmail account, a crawler pointed at a site) is a user integration; see `../user-integration/`.

## Where Integrations Come From

Each folder in `backend/src/integration/` is a plugin with a `manifest.json`, an entry point (`src/main.ts`) and optionally an `icon.png`. Current ones: `crawler`, `ftp`, `gmail`, `google-calendar`, `hello-world`, `jellyfin`, `nextcloud-talk-password`, `trello`.

On boot the loader walks those folders (skipping `_base`), imports each plugin, reads its icon into memory, and stores everything in a plain object keyed by `manifest.domain` (`IntegrationLoaderMap = Record<string, Integration>`). Each entry is `{ manifest, Integration, icon }`, where `Integration` is the plugin class. The class extends `BaseIntegration` in `backend/src/integration/_base/main.ts` and does its work in `runTask()`.

Domains are kebab-case: `google-calendar`, `nextcloud-talk-password`. That's the value stored in `user_integration.integration_domain`.

## The Manifest

The fields the loader knows about (`IntegrationManifest` in `integration-loader.service.ts`):

| Field         | Required | What it's for                                                                                              |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `manifest`    | yes      | Manifest format version, e.g. `1.0.0`                                                                      |
| `domain`      | yes      | Unique id, e.g. `gmail`                                                                                    |
| `name`        | yes      | Display name, e.g. `Gmail`, `FTP Server`                                                                   |
| `version`     | yes      | Plugin version. Stamped on every content row as `integration_version`                                      |
| `description` | yes      |                                                                                                            |
| `author`      | yes      |                                                                                                            |
| `controlFlow` | yes      | Fields the user fills in when connecting. Saved into `user_integration.credentials`                        |
| `configFlow`  | no       | Fields for the per-integration-type config, shared by all of a user's connections of that type (Gmail and Google Calendar use it for the Google OAuth client id and secret) |
| `authType`    | no       | `oauth` or `credentials` (default)                                                                         |
| `display`     | no       | `external` (default): results link to `content.source`. `internal`: open in Canknowpy's own view (FTP, Hello World) |
| `notice`      | no       | `{ title, message? }` shown when someone adds or views it. Hello World uses it to say it's for testing     |
| `credentials` | no       | Describes the stored credential keys (`type`, `required`, `default`, `description`)                        |

### Control Flow Fields

`controlFlow` and `configFlow` are arrays of fields. The field types are `text`, `password`, `number`, `boolean`, `email`, `url` and `link`, rendered by `frontend/src/lib/components/integration/DynamicIntegrationForm.svelte`. Fields can also carry `label`, `required`, `placeholder`, `helpText` and `default`.

`link` is display-only: a button that sends the user somewhere, which is how OAuth integrations start. Gmail's whole control flow is one link:

```json
{
  "type": "link",
  "name": "oauth_link",
  "label": "Authorize Gmail Access",
  "url": "{{BACKEND_URL}}/v1/user-integration/oauth/gmail/authorize",
  "buttonText": "Connect to Gmail",
  "openInNewTab": true
}
```

A credentials integration like FTP lists ordinary fields instead (`host`, `port`, `username`, a `password` field, `baseLocation`, a `recursive` boolean, and so on).

`password` fields, and any field with `"redacted": true`, are never returned by the user-integration API once saved; see `../user-integration/credential-visibility.ts`. The full field language is in `backend/src/integration/_base/LANGUAGE.md`.

`{{BACKEND_URL}}` placeholders anywhere in the manifest are replaced with the `BACKEND_URL` config value before it's returned.

### Availability

A plugin class can add a static `checkAvailability()` returning `IntegrationAvailability` (`{ available, title?, message?, docsUrl? }`), for example when the crawler's headless browser isn't reachable. The service calls it for each integration on the page it returns. A plugin without the method, or a check that throws or returns something malformed, counts as available.

## Endpoints

Under `/v1/integration`. They need a login but no grant (`@GrantPublic`): the catalog is the same for everyone.

| Method | Path                        | What it does                                                                     |
| ------ | --------------------------- | -------------------------------------------------------------------------------- |
| GET    | `/`                         | Lists integrations. Query: `q` (matches name, description or domain), `inDomains`, `ninDomains`, `skip`, `limit`, `sortKey`, `sortValue` |
| GET    | `/:domain`                  | One integration. 404 if no plugin has that domain                                |
| GET    | `/:domain/icon.png`         | The plugin's icon, cached for a day. 404 if it has none                          |

Each result has `domain`, `name`, `description`, `version`, `author`, `manifest`, `controlFlow`, `configFlow`, `display` (defaulted to `external`), `notice` and `availability`:

```json
{
  "domain": "ftp",
  "name": "FTP Server",
  "description": "Integration for FTP servers to discover and download text files",
  "version": "1.0.0",
  "author": "Canknowpy",
  "manifest": "1.0.0",
  "controlFlow": [ { "name": "host", "label": "FTP Host", "type": "text", "required": true } ],
  "display": "internal",
  "availability": { "available": true }
}
```

## Service Methods

`IntegrationService` (`integration.service.ts`) has no caller or permission checks; it only reads the loader.

- `readMany({ q, inDomains, ninDomains, skip, limit, sortKey, sortValue })`: filters, sorts and pages in memory, then adds availability for the returned page only.
- `readOne({ domain })`: throws `IntegrationNotFoundError`.
- `readOneIcon({ domain })`: returns the icon `Buffer`, or throws `IntegrationIconNotFoundError`.

## Related Files

- `backend/src/common/integration-loader/integration-loader.service.ts`
- `backend/src/integration/_base/main.ts`, `LANGUAGE.md` and `README.md`
- `backend/src/integration/*/manifest.json`
- `frontend/src/lib/components/integration/DynamicIntegrationForm.svelte`
- `docs/developer-docs/integration/` and `ai/skills/integrations/SKILL.md` for building a new one
