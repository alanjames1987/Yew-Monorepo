let CRON_ENABLED: boolean = false;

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
let GOOGLE_REDIRECT_URI: string = '';

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  const secrets = JSON.parse(process.env.YEW_SECRETS);

  CRON_ENABLED = secrets.CRON_ENABLED === 'TRUE';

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
  GOOGLE_REDIRECT_URI = secrets.GOOGLE_REDIRECT_URI;
} catch (e) {
  // parse the .env file
  // this happens when running locally
  CRON_ENABLED = process.env.CRON_ENABLED === 'TRUE';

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
  GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;
}

// Construct Redis connection URL
if (REDIS_HOST && REDIS_PORT) {
  const passwordPart = REDIS_PASSWORD ? `:${REDIS_PASSWORD}@` : '';
  const dbPart = REDIS_DB ? `/${REDIS_DB}` : '';
  REDIS_CONNECTION_URL = `redis://${passwordPart}${REDIS_HOST}:${REDIS_PORT}${dbPart}`;
}

export {
  CRON_ENABLED,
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
  GOOGLE_REDIRECT_URI,
};
