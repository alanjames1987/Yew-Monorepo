let LOGGING_ENABLED: boolean = false;
let TRACING_ENABLED: boolean = false;
let METRICS_ENABLED: boolean = false;

let POSTGRES_URL: string = '';
let POSTGRES_PORT: string = '';
let POSTGRES_USERNAME: string = '';
let POSTGRES_PASSWORD: string = '';
let POSTGRES_DB: string = '';

let RABBITMQ_CONNECTION_URL: string = '';

let REDIS_HOST: string = '';
let REDIS_PORT: string = '';
let REDIS_PASSWORD: string = '';
let REDIS_DB: string = '';
let REDIS_CONNECTION_URL: string = '';

let GOOGLE_CLIENT_ID: string = '';
let GOOGLE_CLIENT_SECRET: string = '';

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  const secrets = JSON.parse(process.env.YEW_SECRETS);

  LOGGING_ENABLED = secrets.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = secrets.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = secrets.METRICS_ENABLED?.toLowerCase() === 'true';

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
