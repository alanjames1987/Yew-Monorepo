let NODE_ENV: string = '';
let SERVICE_NAME: string = '';
let HOSTNAME: string = '';
let HTTP_PORT: string = '';

let BACKEND_URL: string = '';
let FRONTEND_URL: string = '';

// ============================================================================
// Integrations Configuration
// ============================================================================

let INTEGRATIONS_ENABLED: boolean = true; // Default to true for production

// Whether to run pending TypeORM migrations at process startup, before
// the app starts accepting traffic. Same "two deployment paths, two
// defaults" split as INTEGRATIONS_ENABLED below - AWS/ECS deploys run
// migrations as their own explicit, manual pipeline step (see
// .gitlab-ci.yml manual-run-production-migration), so this defaults to
// false there and would need YEW_SECRETS.AUTO_MIGRATION = "true" to
// override. The homelab/plain-env path has no equivalent pipeline to run
// a separate migration step from, so it defaults to true there - set
// AUTO_MIGRATION=false explicitly to opt out.
let AUTO_MIGRATION: boolean = false;

// When true, integrations whose manifest declares `authType: "oauth"` are
// excluded from loading entirely (no external auth redirect is reachable
// when running fully offline). See docs/docs/integration/writing-integrations.md.
let OFFLINE_MODE: boolean = false;

// The Crawler integration always renders pages through this HTTP service
// (see backend/src/integration/crawler/src/main.ts and
// plans/crawler-headless-rendering-and-proxy.md) rather than raw fetch(),
// so it can handle JS-rendered pages. No fallback - if unset, Crawler tasks
// fail (surfaced through the same retryable-error path as any other
// connection failure).
let HEADLESS_CRAWLER_URL: string = '';
let HEADLESS_CRAWLER_TOKEN: string = '';

// Optional. A SOCKS5/HTTP proxy URL (e.g. socks5://yew-proxy:9050) appended
// to every headless-crawler request as a Chrome --proxy-server launch flag.
// Unset means headless-crawler renders pages directly, no proxy at all -
// this is never required just to use headless-crawler.
let HEADLESS_CRAWLER_PROXY_SERVER: string = '';

let GOOGLE_CLIENT_ID: string = '';
let GOOGLE_CLIENT_SECRET: string = '';

let OAUTH_REDIRECT_BASE_URL: string = '';

// ============================================================================
// Database Connections
// ============================================================================

let POSTGRES_URL: string = '';
let POSTGRES_PORT: string = '';
let POSTGRES_USERNAME: string = '';
let POSTGRES_PASSWORD: string = '';
let POSTGRES_DB: string = '';

let REDIS_HOST: string = '';
let REDIS_PORT: string = '';
let REDIS_PASSWORD: string = '';
let REDIS_DB: string = '';
let REDIS_CONNECTION_URL: string = '';

let ELASTICSEARCH_HOST: string = '';
let ELASTICSEARCH_PORT: string = '';
let ELASTICSEARCH_USERNAME: string = '';
let ELASTICSEARCH_PASSWORD: string = '';
let ELASTICSEARCH_INDEX: string = '';

// ============================================================================
// Session Configuration
// ============================================================================

let SESSION_SECRET: string = '';
let SESSION_DOMAIN: string = '';

// ============================================================================
// CORS configuration
// ============================================================================

let CORS_ORIGINS: string = '';

// ============================================================================
// Observability Configuration
// ============================================================================

let LOGGING_ENABLED: boolean = false;
let TRACING_ENABLED: boolean = false;
let METRICS_ENABLED: boolean = false;

let LOKI_URL: string = '';

let TEMPO_URL: string = '';

// ============================================================================
// MCP Configuration
// ============================================================================

// Experimental, read-only MCP server (backend/src/mcp) - off by default
// everywhere until it's past the throwaway-experiment stage.
let MCP_SERVER_ENABLED: boolean = false;

// ============================================================================
// Legacy
// ============================================================================

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  const secrets = JSON.parse(process.env.YEW_SECRETS);

  NODE_ENV = secrets.NODE_ENV;
  SERVICE_NAME = secrets.SERVICE_NAME;
  HOSTNAME = secrets.HOSTNAME;
  HTTP_PORT = secrets.HTTP_PORT;

  BACKEND_URL = secrets.BACKEND_URL;
  FRONTEND_URL = secrets.FRONTEND_URL;

  INTEGRATIONS_ENABLED = secrets.INTEGRATIONS_ENABLED?.toLowerCase() === 'true';

  AUTO_MIGRATION = secrets.AUTO_MIGRATION?.toLowerCase() === 'true';

  OFFLINE_MODE = secrets.OFFLINE_MODE?.toLowerCase() === 'true';

  HEADLESS_CRAWLER_URL = secrets.HEADLESS_CRAWLER_URL;
  HEADLESS_CRAWLER_TOKEN = secrets.HEADLESS_CRAWLER_TOKEN;
  HEADLESS_CRAWLER_PROXY_SERVER = secrets.HEADLESS_CRAWLER_PROXY_SERVER;

  GOOGLE_CLIENT_ID = secrets.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = secrets.GOOGLE_CLIENT_SECRET;

  OAUTH_REDIRECT_BASE_URL = secrets.OAUTH_REDIRECT_BASE_URL;

  POSTGRES_URL = secrets.POSTGRES_URL;
  POSTGRES_PORT = secrets.POSTGRES_PORT;
  POSTGRES_USERNAME = secrets.POSTGRES_USERNAME;
  POSTGRES_PASSWORD = secrets.POSTGRES_PASSWORD;
  POSTGRES_DB = secrets.POSTGRES_DB;

  REDIS_HOST = secrets.REDIS_HOST;
  REDIS_PORT = secrets.REDIS_PORT;
  REDIS_PASSWORD = secrets.REDIS_PASSWORD;
  REDIS_DB = secrets.REDIS_DB;

  ELASTICSEARCH_HOST = secrets.ELASTICSEARCH_HOST;
  ELASTICSEARCH_PORT = secrets.ELASTICSEARCH_PORT;
  ELASTICSEARCH_USERNAME = secrets.ELASTICSEARCH_USERNAME;
  ELASTICSEARCH_PASSWORD = secrets.ELASTICSEARCH_PASSWORD;
  ELASTICSEARCH_INDEX = secrets.ELASTICSEARCH_INDEX;

  SESSION_SECRET = secrets.SESSION_SECRET;
  SESSION_DOMAIN = secrets.SESSION_DOMAIN;

  CORS_ORIGINS = secrets.CORS_ORIGINS;

  LOGGING_ENABLED = secrets.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = secrets.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = secrets.METRICS_ENABLED?.toLowerCase() === 'true';

  LOKI_URL = secrets.LOKI_URL;

  TEMPO_URL = secrets.TEMPO_URL;

  MCP_SERVER_ENABLED = secrets.MCP_SERVER_ENABLED?.toLowerCase() === 'true';
} catch (e) {
  NODE_ENV = process.env.NODE_ENV;
  SERVICE_NAME = process.env.SERVICE_NAME;
  HOSTNAME = process.env.HOSTNAME;
  HTTP_PORT = process.env.HTTP_PORT;

  BACKEND_URL = process.env.BACKEND_URL;
  FRONTEND_URL = process.env.FRONTEND_URL;

  INTEGRATIONS_ENABLED =
    process.env.INTEGRATIONS_ENABLED?.toLowerCase() !== 'false';

  AUTO_MIGRATION = process.env.AUTO_MIGRATION?.toLowerCase() !== 'false';

  OFFLINE_MODE = process.env.OFFLINE_MODE?.toLowerCase() === 'true';

  HEADLESS_CRAWLER_URL = process.env.HEADLESS_CRAWLER_URL;
  HEADLESS_CRAWLER_TOKEN = process.env.HEADLESS_CRAWLER_TOKEN;
  HEADLESS_CRAWLER_PROXY_SERVER = process.env.HEADLESS_CRAWLER_PROXY_SERVER;

  GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

  OAUTH_REDIRECT_BASE_URL = process.env.OAUTH_REDIRECT_BASE_URL;

  POSTGRES_URL = process.env.POSTGRES_URL;
  POSTGRES_PORT = process.env.POSTGRES_PORT;
  POSTGRES_USERNAME = process.env.POSTGRES_USERNAME;
  POSTGRES_PASSWORD = process.env.POSTGRES_PASSWORD;
  POSTGRES_DB = process.env.POSTGRES_DB;

  REDIS_HOST = process.env.REDIS_HOST;
  REDIS_PORT = process.env.REDIS_PORT;
  REDIS_PASSWORD = process.env.REDIS_PASSWORD;
  REDIS_DB = process.env.REDIS_DB;

  ELASTICSEARCH_HOST = process.env.ELASTICSEARCH_HOST;
  ELASTICSEARCH_PORT = process.env.ELASTICSEARCH_PORT;
  ELASTICSEARCH_USERNAME = process.env.ELASTICSEARCH_USERNAME;
  ELASTICSEARCH_PASSWORD = process.env.ELASTICSEARCH_PASSWORD;
  ELASTICSEARCH_INDEX = process.env.ELASTICSEARCH_INDEX;

  SESSION_SECRET = process.env.SESSION_SECRET;
  SESSION_DOMAIN = process.env.SESSION_DOMAIN;

  CORS_ORIGINS = process.env.CORS_ORIGINS;

  LOGGING_ENABLED = process.env.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = process.env.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = process.env.METRICS_ENABLED?.toLowerCase() === 'true';

  LOKI_URL = process.env.LOKI_URL;

  TEMPO_URL = process.env.TEMPO_URL;

  MCP_SERVER_ENABLED = process.env.MCP_SERVER_ENABLED?.toLowerCase() === 'true';
}

// Construct Redis connection URL
if (REDIS_HOST && REDIS_PORT) {
  const passwordPart = REDIS_PASSWORD ? `:${REDIS_PASSWORD}@` : '';
  const dbPart = REDIS_DB ? `/${REDIS_DB}` : '';
  REDIS_CONNECTION_URL = `redis://${passwordPart}${REDIS_HOST}:${REDIS_PORT}${dbPart}`;
}

export {
  NODE_ENV,
  SERVICE_NAME,
  HOSTNAME,
  HTTP_PORT,
  BACKEND_URL,
  FRONTEND_URL,
  INTEGRATIONS_ENABLED,
  AUTO_MIGRATION,
  OFFLINE_MODE,
  HEADLESS_CRAWLER_URL,
  HEADLESS_CRAWLER_TOKEN,
  HEADLESS_CRAWLER_PROXY_SERVER,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  OAUTH_REDIRECT_BASE_URL,
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  REDIS_HOST,
  REDIS_PORT,
  REDIS_PASSWORD,
  REDIS_DB,
  REDIS_CONNECTION_URL,
  ELASTICSEARCH_HOST,
  ELASTICSEARCH_PORT,
  ELASTICSEARCH_USERNAME,
  ELASTICSEARCH_PASSWORD,
  ELASTICSEARCH_INDEX,
  SESSION_SECRET,
  SESSION_DOMAIN,
  CORS_ORIGINS,
  LOGGING_ENABLED,
  TRACING_ENABLED,
  METRICS_ENABLED,
  LOKI_URL,
  TEMPO_URL,
  MCP_SERVER_ENABLED,
};
