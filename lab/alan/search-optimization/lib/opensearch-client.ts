import { Client } from '@opensearch-project/opensearch';
import { env } from './env';

export function newOpenSearchClient(): Client {
  // Same heuristic as backend/src/common/opensearch/opensearch.module.ts -
  // port 443 is the public Traefik-fronted endpoint (https), anything else
  // is assumed to be a plain-http same-network/direct port. Keep this in
  // sync with that file's logic rather than hardcoding one protocol -
  // confirmed the hard way that OpenSearch's own direct container port
  // requires https too (self-signed), so getting this wrong doesn't fail
  // loudly, it fails as an opaque socket hang up.
  const protocol = String(env.openSearchPort) === '443' ? 'https' : 'http';
  return new Client({
    node: `${protocol}://${env.openSearchHost}:${env.openSearchPort}`,
    auth: { username: env.openSearchUsername, password: env.openSearchPassword },
  });
}

export const INDEX = env.openSearchIndex + '_alias';
