import { randomBytes } from 'crypto';

import { Injectable, Inject } from '@nestjs/common';
import { default as Redis } from 'ioredis';

// Authorization codes (RFC 6749 - the short-lived code issued at
// /oauth/authorize and redeemed at /oauth/token). Redis-only, no Postgres
// table at all - see plans/mcp-oauth-authorization.md: codes live under a
// minute, are single-use, and are never something a future UI would list
// or let you revoke, unlike tokens. Centralized in Redis (not in-process
// memory) because the instance that issues a code and the instance that
// later redeems it aren't guaranteed to be the same process - same reason
// express-session uses connect-redis instead of its default in-memory
// store.
const CODE_TTL_MS = 90 * 1000; // 90 seconds
const CODE_REDIS_PREFIX = 'oauth_code:';

export interface OauthCodePayload {
  oauthClientId: string;
  userId: string;
  oauthConsentId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  resource: string;
}

@Injectable()
export class OauthCodeService {
  constructor(
    @Inject('REDIS_CLIENT')
    private readonly redisClient: Redis,
  ) {}

  async issueOne(payload: OauthCodePayload): Promise<string> {
    const code = randomBytes(32).toString('base64url');

    await this.redisClient.set(
      `${CODE_REDIS_PREFIX}${code}`,
      JSON.stringify(payload),
      'PX',
      CODE_TTL_MS,
    );

    return code;
  }

  // Single-use: deletes the code as part of reading it, so a replayed
  // code (same value redeemed twice) always fails the second time.
  async redeemOne(code: string): Promise<OauthCodePayload | null> {
    const key = `${CODE_REDIS_PREFIX}${code}`;
    const raw = await this.redisClient.get(key);

    if (!raw) {
      return null;
    }

    await this.redisClient.del(key);

    return JSON.parse(raw) as OauthCodePayload;
  }
}
