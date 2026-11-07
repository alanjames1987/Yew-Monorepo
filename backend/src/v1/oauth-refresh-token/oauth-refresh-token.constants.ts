// Named, documented constants so lifetimes are a one-line change later -
// matching how other tunables already work in this codebase, not
// environment variables. See plans/mcp-oauth-authorization.md.
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export const REFRESH_TOKEN_REDIS_PREFIX = 'oauth_refresh_token:';
