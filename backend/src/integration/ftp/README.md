# FTP Integration

Integration for FTP servers to discover and download text files.

## Installation

Use Node 22

```bash
nvm install 22 --lts
```

## Features

- Downloads text files from FTP servers
- Supports user-configurable file type filtering
- Recursive directory traversal
- Idempotency support (skips already-downloaded files)
- Supports both FTP and FTPS (FTP over TLS/SSL)

## Configuration

### Required Credentials

- `host` - FTP server hostname or IP address
- `port` - FTP server port (default: 21)
- `username` - FTP username
- `password` - FTP password

### Optional Credentials

- `baseLocation` - Starting directory path (default: `/`)
- `fileTypes` - Comma-separated file extensions to download (e.g., `.md,.txt,.json`). Leave empty to download all UTF-8 readable files
- `recursive` - Whether to recursively traverse subdirectories (default: true)
- `maxDepth` - Maximum recursion depth for directory traversal (default: 8)
- `maxFileBytes` - Maximum file size in bytes to download (default: 5242880 / 5MB)
- `secure` - Whether to use FTPS (FTP over TLS/SSL) (default: false)

## File Type Filtering

### User-Specified File Types

Users can specify which file types to download using the `fileTypes` field:

- **Format**: Comma-separated extensions (e.g., `.md,.txt,.srt`)
- **Normalization**: Periods are automatically stripped and extensions are lowercased
- **Examples**:
  - Input: `.md,.txt` → Filters: `md`, `txt`
  - Input: `....md,TXT,.JSON` → Filters: `md`, `txt`, `json`
  - Input: ` .md , .txt ` → Filters: `md`, `txt`

### Default File Types (When Not Specified)

If `fileTypes` is empty or not specified, the integration downloads all UTF-8 readable text files, including:

- **Documents**: `.txt`, `.md`, `.markdown`, `.rst`, `.asciidoc`
- **Subtitles**: `.srt`, `.vtt`, `.sub`, `.ass`, `.ssa`
- **Data**: `.csv`, `.json`, `.xml`, `.yml`, `.yaml`, `.toml`
- **Configuration**: `.ini`, `.conf`, `.cfg`, `.properties`, `.env`
- **Web**: `.html`, `.css`, `.js`, `.ts`, `.jsx`, `.tsx`, `.vue`, `.svelte`
- **Programming**: `.py`, `.java`, `.c`, `.cpp`, `.go`, `.rs`, `.rb`, `.php`, etc.
- **Shell**: `.sh`, `.bash`, `.bat`, `.ps1`
- **Database**: `.sql`, `.psql`, `.mysql`
- **Other**: `.log`, `.diff`, `.patch`, `.svg`, `.graphql`, etc.

Binary files (e.g., `.jpg`, `.pdf`, `.exe`, `.zip`) are automatically skipped.

## Testing

### Real Integration Testing (No Mocks)

These tests run against a real FTP server you control.

1. Set up FTP server credentials and fixtures in `.env`:

```bash
cp .env.example .env
# Edit .env with your FTP credentials
```

2. Enable live tests and run:

```bash
RUN_FTP_INTEGRATION_TESTS=true npm test -- integration/ftp/test/test.spec.ts
```

## How It Works

### Task Flow

1. **Start Task** (Priority 1)
   - Triggered by polling system every minute
   - Delegates to `listDirectory` with base location

2. **List Directory Task** (Priority 2+)
   - Lists all files and subdirectories in the given path
   - Filters files based on user-specified file types (if configured)
   - Checks `contentExists` to skip already-downloaded files
   - Creates `downloadFile` tasks for new text files
   - Creates `listDirectory` tasks for subdirectories (if recursive mode enabled)

3. **Download File Task** (Priority 2+)
   - Downloads the file content from FTP server
   - Detects character encoding (UTF-8, ASCII, etc.)
   - Creates output with file content and metadata
   - Output persisted to database for search indexing

### Idempotency

The integration uses the full file path (including extension) as the external ID:

- **Example**: `/documents/report.txt`
- **Database Field**: `externalId`
- **Purpose**: Prevents re-downloading the same file on subsequent syncs

### Polling Contract

The integration follows the polling system's output contract:

- `output.code: 200` → File successfully downloaded (persisted to database)
- Failed FTP downloads/listings emit no persisted output rows from this integration
- `output.id` → Maps to database `externalId` (used for idempotency)
- `output.content` → Maps to database `content` (JSON structure)
- `output.timestamp` → Maps to database `externalTimestamp` (file modification date)
- `output.searchableText` → Maps to database `searchableText` (indexed for search)

Note: Polling infrastructure can persist non-200 rows when `id` is present, but FTP intentionally emits only successful persisted outputs.

## Development

### Build

```bash
npm run build
```

### Watch Mode

```bash
npm run build:watch
```

### Format

```bash
npm run format
```
