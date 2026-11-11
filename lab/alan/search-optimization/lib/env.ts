import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name} - copy .env.example to .env and fill it in`);
  }
  return value;
}

export const env = {
  backendUrl: process.env.BACKEND_URL || 'http://localhost:8444',
  backendHttpPort: process.env.BACKEND_HTTP_PORT || '8444',

  postgresUrl: process.env.POSTGRES_URL || 'localhost',
  postgresPort: process.env.POSTGRES_PORT || '5434',
  postgresUsername: process.env.POSTGRES_USERNAME || '',
  postgresPassword: process.env.POSTGRES_PASSWORD || '',
  postgresDb: process.env.POSTGRES_DB || 'yew-prod',

  openSearchHost: process.env.OPENSEARCH_HOST || 'localhost',
  openSearchPort: process.env.OPENSEARCH_PORT || '9201',
  openSearchUsername: process.env.OPENSEARCH_USERNAME || '',
  openSearchPassword: process.env.OPENSEARCH_PASSWORD || '',
  openSearchIndex: process.env.OPENSEARCH_INDEX || 'user_integration_content_prod',

  redisHost: process.env.REDIS_HOST || 'localhost',
  redisPort: process.env.REDIS_PORT || '6379',
  redisPassword: process.env.REDIS_PASSWORD || '',
  redisDb: process.env.REDIS_DB || '1',

  sessionSecret: process.env.SESSION_SECRET || 'change-this-in-production',

  testUserEmail: process.env.TEST_USER_EMAIL || '',
  testUserId: process.env.TEST_USER_ID || '',
  testUserSessionCookie: process.env.TEST_USER_SESSION_COOKIE || '',

  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  generationModel: process.env.GENERATION_MODEL || 'anthropic:claude-opus-4-8',
  judgeModel: process.env.JUDGE_MODEL || 'openai:gpt-5',

  requireTestUser() {
    required('TEST_USER_ID');
    required('TEST_USER_SESSION_COOKIE');
  },
};
