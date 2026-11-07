// Canonical resource URI (RFC 8707) - used consistently in Protected
// Resource Metadata, the `resource` parameter validation at
// /oauth/authorize and /oauth/token, and audience checks. See
// plans/mcp-oauth-authorization.md.
export const MCP_CANONICAL_RESOURCE_URI = 'https://api.yewsearch.com/mcp';

export const OAUTH_ISSUER = 'https://api.yewsearch.com';

export const PROTECTED_RESOURCE_METADATA_URL =
  'https://api.yewsearch.com/.well-known/oauth-protected-resource';
