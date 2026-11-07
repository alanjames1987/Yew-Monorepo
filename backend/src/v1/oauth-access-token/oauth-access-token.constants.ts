// Named, documented constants so lifetimes are a one-line change later -
// matching how other tunables already work in this codebase (e.g.
// SEARCH_SUMMARY_TIMEOUT_MS), not environment variables. See
// plans/mcp-oauth-authorization.md.
export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export const ACCESS_TOKEN_REDIS_PREFIX = 'oauth_access_token:';
