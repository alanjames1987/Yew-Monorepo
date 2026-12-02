# Integration

The integration service provides a read-only catalog of available integrations that users can connect to. It loads integration manifests from the file system at startup and serves them via API. This is the "app store" - showing which integrations are available (Gmail, Slack, FTP, etc.) before users configure them.

## Design Philosophy

Following patterns from **Home Assistant** and **N8N**, we use:
- **In-memory catalog** - Integration manifests loaded at startup, no database storage
- **File-based integrations** - Each integration is a directory with manifest.json and icon.png
- **Dynamic control flow** - UI forms generated from manifest controlFlow definitions
- **Variable interpolation** - Runtime variables like {{BACKEND_URL}} replaced in manifests
- **Extensible** - New integrations added by creating new directories

## Architecture

### No Database Storage

Unlike other modules, the integration service does **not** store data in the database:
- Integration manifests are loaded from file system at startup
- Stored in-memory by IntegrationLoaderService
- Served via read-only API endpoints
- No CREATE, UPDATE, or DELETE operations

### Integration Structure

Each integration is a directory in `backend/src/integration/`:

```
backend/src/integration/
├── gmail/
│   ├── manifest.json      # Integration metadata and control flow
│   ├── icon.png           # 512x512 PNG icon
│   └── src/
│       └── main.ts        # Integration implementation
├── slack/
│   ├── manifest.json
│   ├── icon.png
│   └── src/
│       └── main.ts
└── ftp/
    ├── manifest.json
    ├── icon.png
    └── src/
        └── main.ts
```

### Manifest Structure

Each integration's `manifest.json` defines its metadata and configuration UI:

```json
{
  "domain": "gmail",
  "name": "Gmail",
  "description": "Search your Gmail emails",
  "version": "1.0.0",
  "author": "Yew Search",
  "manifest": "1.0.0",
  "controlFlow": [
    {
      "type": "oauth",
      "name": "authentication",
      "label": "Gmail Authentication",
      "description": "Connect your Gmail account",
      "config": {
        "authUrl": "{{BACKEND_URL}}/v1/user-integration/oauth/gmail/authorize",
        "scopes": ["https://www.googleapis.com/auth/gmail.readonly"]
      }
    }
  ]
}
```

### Control Flow

The `controlFlow` array defines the UI and configuration steps:

**OAuth Example:**
```json
{
  "type": "oauth",
  "name": "authentication",
  "label": "Gmail Authentication",
  "config": {
    "authUrl": "{{BACKEND_URL}}/v1/user-integration/oauth/gmail/authorize"
  }
}
```

**Form Input Example:**
```json
{
  "type": "input",
  "name": "host",
  "label": "FTP Server",
  "description": "Enter the FTP server hostname or IP address",
  "config": {
    "inputType": "text",
    "placeholder": "ftp.example.com",
    "required": true
  }
}
```

**Password Input Example:**
```json
{
  "type": "input",
  "name": "password",
  "label": "Password",
  "config": {
    "inputType": "password",
    "required": true
  }
}
```

## Integration Manifest

| Field          | Type   | Description                                                  |
| -------------- | ------ | ------------------------------------------------------------ |
| **domain**     | string | Unique identifier (snake_case, e.g., `"gmail"`, `"ftp"`)    |
| **name**       | string | Display name (e.g., `"Gmail"`, `"FTP Server"`)               |
| **description**| string | Short description of what the integration does               |
| **version**    | string | Integration version (semver, e.g., `"1.0.0"`)                |
| **author**     | string | Integration author (e.g., `"Yew Search"`, `"Community"`)            |
| **manifest**   | string | Manifest schema version (currently `"1.0.0"`)                |
| **controlFlow**| array  | UI configuration steps (OAuth, forms, etc.)                  |

## Example Integrations

### Gmail (OAuth)

```json
{
  "domain": "gmail",
  "name": "Gmail",
  "description": "Search your Gmail emails",
  "version": "1.0.0",
  "author": "Yew Search",
  "manifest": "1.0.0",
  "controlFlow": [
    {
      "type": "oauth",
      "name": "authentication",
      "label": "Gmail Authentication",
      "description": "Connect your Gmail account",
      "config": {
        "authUrl": "{{BACKEND_URL}}/v1/user-integration/oauth/gmail/authorize",
        "scopes": ["https://www.googleapis.com/auth/gmail.readonly"]
      }
    }
  ]
}
```

### FTP (Form-based)

```json
{
  "domain": "ftp",
  "name": "FTP Server",
  "description": "Connect to an FTP server",
  "version": "1.0.0",
  "author": "Yew Search",
  "manifest": "1.0.0",
  "controlFlow": [
    {
      "type": "input",
      "name": "host",
      "label": "FTP Server",
      "config": {
        "inputType": "text",
        "placeholder": "ftp.example.com",
        "required": true
      }
    },
    {
      "type": "input",
      "name": "username",
      "label": "Username",
      "config": {
        "inputType": "text",
        "required": true
      }
    },
    {
      "type": "input",
      "name": "password",
      "label": "Password",
      "config": {
        "inputType": "password",
        "required": true
      }
    }
  ]
}
```

### Slack (OAuth)

```json
{
  "domain": "slack",
  "name": "Slack",
  "description": "Search your Slack messages",
  "version": "1.0.0",
  "author": "Yew Search",
  "manifest": "1.0.0",
  "controlFlow": [
    {
      "type": "oauth",
      "name": "authentication",
      "label": "Slack Authentication",
      "config": {
        "authUrl": "{{BACKEND_URL}}/v1/user-integration/oauth/slack/authorize",
        "scopes": ["channels:read", "channels:history"]
      }
    }
  ]
}
```

## Variable Interpolation

Manifests support runtime variable replacement:

**Available Variables:**
- `{{BACKEND_URL}}` - Backend API URL (e.g., `https://api.example.com`)

**Example:**
```json
"authUrl": "{{BACKEND_URL}}/v1/user-integration/oauth/gmail/authorize"
```

**After interpolation:**
```json
"authUrl": "https://api.example.com/v1/user-integration/oauth/gmail/authorize"
```

## Service Methods

### readMany

List all available integrations with optional filtering.

**Input:**
```typescript
{
  q?: string;              // Search query (name, description, domain)
  inDomains?: string[];    // Only include these domains
  ninDomains?: string[];   // Exclude these domains
  skip?: number;           // Pagination offset
  limit?: number;          // Max results
  sortKey?: string;        // Sort by field
  sortValue?: string;      // 'asc' or 'desc'
}
```

**Returns:**
```typescript
{
  total: number;
  results: Integration[];
}
```

**Example:**
```typescript
// Get all integrations
const { total, results } = await integrationService.readMany({});

// Search for "mail" integrations
const { results } = await integrationService.readMany({
  q: 'mail'
});

// Get only Gmail and Slack
const { results } = await integrationService.readMany({
  inDomains: ['gmail', 'slack']
});
```

### readOne

Get a specific integration by domain.

**Input:**
```typescript
{
  domain: string;  // e.g., 'gmail', 'slack', 'ftp'
}
```

**Returns:** Integration manifest object

**Throws:**
- `IntegrationNotFoundError` - Integration not loaded or doesn't exist

### readOneIcon

Get the icon image for an integration.

**Input:**
```typescript
{
  domain: string;
}
```

**Returns:** Buffer containing PNG image data

**Throws:**
- `IntegrationIconNotFoundError` - Icon not found or integration doesn't exist

## API Endpoints

### List Integrations

```
GET /v1/integration?q=mail&skip=0&limit=10
```

**Query Parameters:**
- `q` - Search query (optional)
- `inDomains[]` - Include only these domains (optional, repeatable)
- `ninDomains[]` - Exclude these domains (optional, repeatable)
- `skip` - Pagination offset (default: 0)
- `limit` - Max results (default: 10)
- `sortKey` - Field to sort by (optional)
- `sortValue` - Sort direction: 'asc' or 'desc' (optional)

**Response:**
```json
{
  "query": {
    "q": "mail",
    "skip": 0,
    "limit": 10
  },
  "pagination": {
    "total": 2
  },
  "results": [
    {
      "domain": "gmail",
      "name": "Gmail",
      "description": "Search your Gmail emails",
      "version": "1.0.0",
      "author": "Yew Search",
      "manifest": "1.0.0",
      "controlFlow": [...]
    }
  ]
}
```

### Get Single Integration

```
GET /v1/integration/gmail
```

**Response:**
```json
{
  "result": {
    "domain": "gmail",
    "name": "Gmail",
    "description": "Search your Gmail emails",
    "version": "1.0.0",
    "author": "Yew Search",
    "manifest": "1.0.0",
    "controlFlow": [...]
  }
}
```

### Get Integration Icon

```
GET /v1/integration/gmail/icon.png
```

**Response:**
- Content-Type: `image/png`
- Cache-Control: `public, max-age=86400` (24 hours)
- Body: PNG image data (512x512 recommended)

## Frontend Usage

### Integration List Page

1. Fetch available integrations: `GET /v1/integration`
2. Display grid of integration cards (name, icon, description)
3. User clicks "Add Integration" button
4. Open modal with dynamic form based on `controlFlow`

### Dynamic Form Generation

Frontend reads `controlFlow` array and generates UI:

**OAuth Step:**
```typescript
if (step.type === 'oauth') {
  // Show "Connect" button
  // On click: redirect to step.config.authUrl
}
```

**Input Step:**
```typescript
if (step.type === 'input') {
  // Render input field
  // Type: step.config.inputType (text, password, email, etc.)
  // Label: step.label
  // Placeholder: step.config.placeholder
  // Required: step.config.required
}
```

### Example Frontend Flow

```typescript
// 1. Fetch integration manifest
const response = await fetch('/v1/integration/gmail');
const { result } = await response.json();

// 2. Generate form from controlFlow
result.controlFlow.forEach(step => {
  if (step.type === 'oauth') {
    // Render OAuth button
    <button onclick={() => window.location.href = step.config.authUrl}>
      Connect Gmail
    </button>
  }
});

// 3. User clicks button, redirected to OAuth
// 4. After OAuth: user-integration created automatically
// 5. Redirect to user-integration detail page
```

## Loading Process

### Startup

1. **IntegrationLoaderService** scans `backend/src/integration/` directory
2. For each subdirectory:
   - Read `manifest.json`
   - Load `icon.png` into memory
   - Import `src/main.ts` (integration class)
3. Store in-memory registry (Map<string, LoadedIntegration>)
4. Ready to serve via API

### Hot Reload

Currently, integrations are loaded at startup only. Adding new integrations requires server restart.

**Future enhancement:** Watch file system for changes and reload dynamically.

## Integration Development

### Creating a New Integration

1. Create directory: `backend/src/integration/my-integration/`
2. Create `manifest.json`:
```json
{
  "domain": "my_integration",
  "name": "My Integration",
  "description": "Describe what it does",
  "version": "1.0.0",
  "author": "Your Name",
  "manifest": "1.0.0",
  "controlFlow": [...]
}
```
3. Add `icon.png` (512x512 PNG recommended)
4. Create `src/main.ts` with integration class
5. Restart server to load

### Control Flow Types

**OAuth:**
```json
{
  "type": "oauth",
  "name": "authentication",
  "label": "Authentication",
  "config": {
    "authUrl": "{{BACKEND_URL}}/v1/user-integration/oauth/my-integration/authorize"
  }
}
```

**Text Input:**
```json
{
  "type": "input",
  "name": "field_name",
  "label": "Field Label",
  "config": {
    "inputType": "text",
    "placeholder": "Enter value",
    "required": true
  }
}
```

**Password Input:**
```json
{
  "type": "input",
  "name": "password",
  "label": "Password",
  "config": {
    "inputType": "password",
    "required": true
  }
}
```

## Filtering

### Search Query

Search by name, description, or domain:

```
GET /v1/integration?q=mail
```

Matches:
- `"name": "Gmail"` ✓
- `"description": "Search your Gmail emails"` ✓
- `"domain": "gmail"` ✓

### Domain Inclusion

Only return specific integrations:

```
GET /v1/integration?inDomains[]=gmail&inDomains[]=slack
```

Returns only Gmail and Slack integrations.

### Domain Exclusion

Exclude specific integrations:

```
GET /v1/integration?ninDomains[]=ftp
```

Returns all integrations except FTP.

## Caching

### Icons

Icon images are cached in-memory at startup:
- Loaded once from disk
- Served from memory on each request
- HTTP Cache-Control header: 24 hours

### Manifests

Manifests are cached in-memory:
- Loaded once at startup
- Variable interpolation happens on each request
- No HTTP caching (allows dynamic variable updates)

## Relations

**Integration → UserIntegration:**
- One integration can be connected by many users
- Integration service is read-only catalog
- UserIntegration service creates actual connections

**Integration → UserIntegrationContent:**
- Content is retrieved by user-integrations
- Integration defines content structure and searchableText generation

## Notes

- Integration service is read-only (no CREATE, UPDATE, DELETE)
- No database storage (in-memory from file system)
- Integrations loaded at startup via IntegrationLoaderService
- Variable interpolation allows runtime configuration ({{BACKEND_URL}})
- Frontend generates dynamic forms from controlFlow definitions
- Icons served as PNG images with 24-hour cache
- New integrations require server restart to load
