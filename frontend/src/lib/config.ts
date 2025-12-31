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
  backendUrl: string;
}

// Load from window (injected by config.js)
const loadedConfig = (window as any).APP_CONFIG as AppConfig | undefined;

// Export config with fallback for local dev
export const config: AppConfig = {
  backendUrl: loadedConfig?.backendUrl || 'http://localhost:3000'
};
