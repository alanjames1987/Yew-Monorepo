import { createHash } from 'crypto';

/**
 * Deterministic SHA-256 digest (hex) of a raw API key.
 *
 * SHA-256 - not argon2 - is correct here: an API key is high-entropy and
 * machine-generated, so there is no weak password to slow-hash, and auth must
 * be able to resolve a presented key to its row in a single indexed lookup,
 * which a salted/non-deterministic hash makes impossible. The stored digest is
 * still irreversible, so a database leak exposes no usable keys.
 *
 * Shared by ApiKeyService (at creation) and AuthorizationGuard (at auth time)
 * so both sides hash identically.
 */
export function hashApiKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}
