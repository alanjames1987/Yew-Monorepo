import {
  BACKEND_URL,
  OAUTH_REDIRECT_BASE_URL,
} from '../../common/config/secrets';

// The backend's public address, the same base the OAuth integrations build
// their redirect URIs from. On the hosted service this is
// https://api.yewsearch.com; a self-hosted install points it at its own
// backend so AI clients are sent back to that server, not ours. Falls back
// to BACKEND_URL when the redirect base isn't set.
const PUBLIC_BACKEND_URL = (
  OAUTH_REDIRECT_BASE_URL ||
  BACKEND_URL ||
  ''
).replace(/\/+$/, '');

// Canonical resource URI (RFC 8707) - used consistently in Protected
// Resource Metadata, the `resource` parameter validation at
// /oauth/authorize and /oauth/token, and audience checks.
export const MCP_CANONICAL_RESOURCE_URI = `${PUBLIC_BACKEND_URL}/mcp`;

export const OAUTH_ISSUER = PUBLIC_BACKEND_URL;

export const PROTECTED_RESOURCE_METADATA_URL = `${PUBLIC_BACKEND_URL}/.well-known/oauth-protected-resource`;
