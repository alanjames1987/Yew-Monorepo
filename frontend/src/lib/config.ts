/**
 * Application configuration loaded from runtime config file.
 *
 * In production (Docker), config.js is generated at container startup
 * with the BACKEND_URL environment variable.
 *
 * In local development, falls back to localhost:3000 or uses
 * public/config.js if present.
 */

interface AppConfig {
  BACKEND_URL: string;
}

// Load from window (injected by config.js)
const loadedConfig = (window as Window & { APP_CONFIG?: AppConfig }).APP_CONFIG;

// Export config with fallback for local dev
export const config: AppConfig = {
  BACKEND_URL: loadedConfig?.BACKEND_URL || 'http://localhost:3000',
};
