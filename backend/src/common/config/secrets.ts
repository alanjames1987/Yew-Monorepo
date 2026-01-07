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
// Legacy
// ============================================================================

let RABBITMQ_CONNECTION_URL: string = '';

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  const secrets = JSON.parse(process.env.YEW_SECRETS);

  LOGGING_ENABLED = secrets.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = secrets.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = secrets.METRICS_ENABLED?.toLowerCase() === 'true';
  INTEGRATIONS_ENABLED = secrets.INTEGRATIONS_ENABLED?.toLowerCase() === 'true';

  HTTP_PORT = secrets.HTTP_PORT;
  NODE_ENV = secrets.NODE_ENV;
  SERVICE_NAME = secrets.SERVICE_NAME;
  HOSTNAME = secrets.HOSTNAME;

  SESSION_SECRET = secrets.SESSION_SECRET;
  SESSION_DOMAIN = secrets.SESSION_DOMAIN;
  CORS_ORIGINS = secrets.CORS_ORIGINS;

  LOKI_URL = secrets.LOKI_URL;
  TEMPO_URL = secrets.TEMPO_URL;

  OAUTH_REDIRECT_BASE_URL = secrets.OAUTH_REDIRECT_BASE_URL;
  FRONTEND_URL = secrets.FRONTEND_URL;
  BACKEND_URL = secrets.BACKEND_URL;

  POSTGRES_URL = secrets.POSTGRES_URL;
  POSTGRES_PORT = secrets.POSTGRES_PORT;
  POSTGRES_USERNAME = secrets.POSTGRES_USERNAME;
  POSTGRES_PASSWORD = secrets.POSTGRES_PASSWORD;
  POSTGRES_DB = secrets.POSTGRES_DB;

  RABBITMQ_CONNECTION_URL = secrets.RABBITMQ_CONNECTION_URL;

  REDIS_HOST = secrets.REDIS_HOST;
  REDIS_PORT = secrets.REDIS_PORT;
  REDIS_PASSWORD = secrets.REDIS_PASSWORD;
  REDIS_DB = secrets.REDIS_DB;

  GOOGLE_CLIENT_ID = secrets.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = secrets.GOOGLE_CLIENT_SECRET;
} catch (e) {
  LOGGING_ENABLED = process.env.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = process.env.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = process.env.METRICS_ENABLED?.toLowerCase() === 'true';
  INTEGRATIONS_ENABLED =
    process.env.INTEGRATIONS_ENABLED?.toLowerCase() !== 'false'; // Default true unless explicitly set to false

  HTTP_PORT = process.env.HTTP_PORT;
  NODE_ENV = process.env.NODE_ENV;
  SERVICE_NAME = process.env.SERVICE_NAME;
  HOSTNAME = process.env.HOSTNAME;

  SESSION_SECRET = process.env.SESSION_SECRET;
  SESSION_DOMAIN = process.env.SESSION_DOMAIN;
  CORS_ORIGINS = process.env.CORS_ORIGINS;

  LOKI_URL = process.env.LOKI_URL;
  TEMPO_URL = process.env.TEMPO_URL;

  OAUTH_REDIRECT_BASE_URL = process.env.OAUTH_REDIRECT_BASE_URL;
  FRONTEND_URL = process.env.FRONTEND_URL;
  BACKEND_URL = process.env.BACKEND_URL;

  POSTGRES_URL = process.env.POSTGRES_URL;
  POSTGRES_PORT = process.env.POSTGRES_PORT;
  POSTGRES_USERNAME = process.env.POSTGRES_USERNAME;
  POSTGRES_PASSWORD = process.env.POSTGRES_PASSWORD;
  POSTGRES_DB = process.env.POSTGRES_DB;

  RABBITMQ_CONNECTION_URL = process.env.RABBITMQ_CONNECTION_URL;

  REDIS_HOST = process.env.REDIS_HOST;
  REDIS_PORT = process.env.REDIS_PORT;
  REDIS_PASSWORD = process.env.REDIS_PASSWORD;
  REDIS_DB = process.env.REDIS_DB;

  GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
}

// Construct Redis connection URL
if (REDIS_HOST && REDIS_PORT) {
  const passwordPart = REDIS_PASSWORD ? `:${REDIS_PASSWORD}@` : '';
  const dbPart = REDIS_DB ? `/${REDIS_DB}` : '';
  REDIS_CONNECTION_URL = `redis://${passwordPart}${REDIS_HOST}:${REDIS_PORT}${dbPart}`;
}

export {
  LOGGING_ENABLED,
  TRACING_ENABLED,
  METRICS_ENABLED,
  INTEGRATIONS_ENABLED,
  HTTP_PORT,
  NODE_ENV,
  SERVICE_NAME,
  HOSTNAME,
  SESSION_SECRET,
  SESSION_DOMAIN,
  CORS_ORIGINS,
  LOKI_URL,
  TEMPO_URL,
  OAUTH_REDIRECT_BASE_URL,
  FRONTEND_URL,
  BACKEND_URL,
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  RABBITMQ_CONNECTION_URL,
  REDIS_HOST,
  REDIS_PORT,
  REDIS_PASSWORD,
  REDIS_DB,
  REDIS_CONNECTION_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
};
