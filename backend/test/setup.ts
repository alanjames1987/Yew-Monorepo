import * as dotenv from 'dotenv';

// Load .env.test and override any existing environment variables
dotenv.config({ path: '.env.test', override: true });
