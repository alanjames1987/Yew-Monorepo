import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

// Load .env.test if it exists (local development)
// Otherwise, use environment variables from CI (GitHub Actions, GitLab CI, etc.)
const envTestPath = path.resolve(__dirname, '../.env.test');

if (fs.existsSync(envTestPath)) {
  // Local development: Load .env.test and override any existing environment variables
  dotenv.config({ path: '.env.test', override: true });
} else {
  // CI environment: Use environment variables set by the CI platform
  // No need to do anything - process.env already has the values
}
