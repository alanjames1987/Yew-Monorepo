import { randomBytes } from 'crypto';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';

import { OauthCodeEntity } from './entities/oauth-code.entity';

// Authorization codes (RFC 6749 - the short-lived code issued at
// /oauth/authorize and redeemed at /oauth/token). Codes live under two
// minutes, are single-use, and are never something a future UI would list
// or let you revoke, unlike tokens. In Postgres (not in-process memory)
// because the instance that issues a code and the instance that later
// redeems it aren't guaranteed to be the same process. See
// plans/mcp-oauth-authorization.md.
const CODE_TTL_MS = 90 * 1000; // 90 seconds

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
    @InjectRepository(OauthCodeEntity)
    private readonly oauthCodeRepository: Repository<OauthCodeEntity>,
  ) {}

  async issueOne(payload: OauthCodePayload): Promise<string> {
    const code = randomBytes(32).toString('base64url');

    await this.oauthCodeRepository.insert({
      code,
      oauthClientId: payload.oauthClientId,
      userId: payload.userId,
      oauthConsentId: payload.oauthConsentId,
      redirectUri: payload.redirectUri,
      codeChallenge: payload.codeChallenge,
      codeChallengeMethod: payload.codeChallengeMethod,
      resource: payload.resource,
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    });

    return code;
  }

  // Single-use: the delete is the read, so a replayed code (same value
  // redeemed twice) always fails the second time.
  async redeemOne(code: string): Promise<OauthCodePayload | null> {
    const { raw } = await this.oauthCodeRepository
      .createQueryBuilder()
      .delete()
      .where('code = :code', { code })
      .andWhere('expires_at > :now', { now: new Date() })
      .returning('*')
      .execute();

    const row = raw[0];

    if (!row) {
      return null;
    }

    return {
      oauthClientId: row.oauth_client_id,
      userId: row.user_id,
      oauthConsentId: row.oauth_consent_id,
      redirectUri: row.redirect_uri,
      codeChallenge: row.code_challenge,
      codeChallengeMethod: row.code_challenge_method,
      resource: row.resource,
    };
  }

  async deleteExpired(): Promise<void> {
    await this.oauthCodeRepository.delete({
      expiresAt: LessThanOrEqual(new Date()),
    });
  }
}
