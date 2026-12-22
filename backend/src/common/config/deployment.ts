// Settings that used to follow from NODE_ENV=production, which meant "the
// hosted yewsearch.com service". A self-hosted install can run in production
// mode too, so each one is now driven by its own setting, and production
// alone no longer points anything at yewsearch.com.

// Whether to connect to Postgres over TLS (POSTGRES_SSL=true), for a managed
// database such as RDS. The bundled postgres container doesn't serve TLS.
export function postgresSslOption(
  postgresSsl: boolean,
): false | { rejectUnauthorized: false } {
  return postgresSsl ? { rejectUnauthorized: false } : false;
}

// The login cookie's domain. Only set in production with SESSION_DOMAIN
// given, for example "yewsearch.com" to share it across subdomains.
// Otherwise the cookie belongs to the backend's own host, which works for
// any domain, IP or localhost.
export function sessionCookieDomain(
  nodeEnv: string | undefined,
  sessionDomain: string | undefined,
): string | undefined {
  if (nodeEnv !== 'production') return undefined;
  return sessionDomain?.trim() || undefined;
}

// The browser origins allowed when CORS_ORIGINS isn't set: the web app's
// address (FRONTEND_URL) in production, and the Vite dev server otherwise
export function defaultCorsOrigins(
  nodeEnv: string | undefined,
  frontendUrl: string | undefined,
): string[] {
  const devServer = ['http://localhost:5173', 'http://127.0.0.1:5173'];
  if (nodeEnv !== 'production') return devServer;
  return frontendUrl?.trim() ? [frontendUrl.trim()] : devServer;
}
