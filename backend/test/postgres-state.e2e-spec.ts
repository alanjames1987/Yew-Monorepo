import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { default as request } from 'supertest';
import { Repository } from 'typeorm';

import { App, firstOrganizationOf } from './util/app.module';
import {
  createUser,
  createUserAndSessionCookie,
  userMock,
} from './util/user.mock';

import { OauthRefreshLockService } from '../src/common/credential/oauth-refresh-lock.service';
import { OauthRefreshLockEntity } from '../src/common/credential/entities/oauth-refresh-lock.entity';
import { SessionEntity } from '../src/common/session/entities/session.entity';
import { SessionStore } from '../src/common/session/session.store';
import { SessionService } from '../src/common/session/session.service';
import { ExpiredRowCleanupService } from '../src/common/expired-row-cleanup/expired-row-cleanup.service';
import { OauthAccessTokenService } from '../src/v1/oauth-access-token/oauth-access-token.service';
import { OauthAccessTokenEntity } from '../src/v1/oauth-access-token/entities/oauth-access-token.entity';
import { OauthClientEntity } from '../src/v1/oauth-client/entities/oauth-client.entity';
import { OauthConsentEntity } from '../src/v1/oauth-consent/entities/oauth-consent.entity';
import { OauthCodeService } from '../src/v1/oauth-flow/oauth-code.service';
import { OauthCodeEntity } from '../src/v1/oauth-flow/entities/oauth-code.entity';
import { OauthRefreshTokenService } from '../src/v1/oauth-refresh-token/oauth-refresh-token.service';
import { OauthRefreshTokenEntity } from '../src/v1/oauth-refresh-token/entities/oauth-refresh-token.entity';
import { OauthRefreshTokenInvalidError } from '../src/v1/oauth-refresh-token/oauth-refresh-token.error';
import { systemCaller } from '../src/common/permission/caller';

// Login sessions, OAuth refresh locks, authorization codes and MCP tokens
// all live in Postgres. Postgres doesn't expire rows itself, so most of
// this is about expired rows not counting.
describe('State kept in Postgres (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  const past = new Date(Date.now() - 1000);
  const repository = <T extends object>(entity: new () => T): Repository<T> =>
    app.get<Repository<T>>(getRepositoryToken(entity), { strict: false });
  const get = <T>(type: new (...args: any[]) => T): T =>
    app.get(type, { strict: false });

  // Codes, locks and tokens reference a real user, client, consent and
  // integration (foreign keys).
  const realGrant = async () => {
    const user = await createUser({ options, user: userMock.user });
    const client = await repository(OauthClientEntity).save({
      clientId: randomUUID(),
      clientName: 'test',
      redirectUris: ['http://localhost/callback'],
    });
    const consent = await repository(OauthConsentEntity).save({
      userId: user.id,
      organizationId: await firstOrganizationOf(options.dataSource, user.id),
      oauthClientId: client.id,
      scope: [],
    });
    return {
      userId: user.id as string,
      oauthClientId: client.id,
      oauthConsentId: consent.id,
    };
  };
  const realIntegrationId = async (userId: string): Promise<string> => {
    const saved = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'hello-world',
      }),
    );
    return saved.id;
  };

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.close();
  });

  describe('sessions', () => {
    const me = (cookie: string) =>
      request(app.getHttpServer())
        .get('/v1/user-session/me')
        .set('Cookie', cookie);
    const login = () =>
      createUserAndSessionCookie({ options, user: userMock.user });

    it('logging in stores a session that requests are checked against', async () => {
      const { session, cookie } = await login();

      const rows = await repository(SessionEntity).find();
      expect(rows).toHaveLength(1);
      expect(rows[0].sid).toBe(session.sessionId);
      await me(cookie).expect(200);
    });

    it('an expired session is rejected, even before it is cleaned up', async () => {
      const { session, cookie } = await login();
      await repository(SessionEntity).update(
        { sid: session.sessionId },
        { expiresAt: past },
      );

      await me(cookie).expect(403);
      expect(await repository(SessionEntity).count()).toBe(1);
    });

    it('logging out removes the session', async () => {
      const { cookie } = await login();

      await request(app.getHttpServer())
        .delete('/v1/user-session/me')
        .set('Cookie', cookie)
        .expect(200);

      await me(cookie).expect(403);
      expect(await repository(SessionEntity).count()).toBe(0);
    });

    it('logging out another device rejects that device and not this one', async () => {
      const here = await login();
      const there = await request(app.getHttpServer())
        .post('/v1/user-session')
        .send({
          email: userMock.user.email,
          password: userMock.user.password,
        });
      const thereCookie = there.headers['set-cookie'][0];
      await me(thereCookie).expect(200);

      await request(app.getHttpServer())
        .delete(`/v1/user-session/${there.body.result.sessionId}`)
        .set('Cookie', here.cookie)
        .expect(204);

      await me(thereCookie).expect(403);
      await me(here.cookie).expect(200);
    });

    it('touch moves the expiry of a live session and never brings one back', async () => {
      const store = get(SessionStore);
      const service = get(SessionService);
      const expires = new Date(Date.now() + 60_000);
      const touch = (sid: string) =>
        new Promise<void>((resolve, reject) =>
          store.touch(sid, { cookie: { expires } } as any, (error) =>
            error ? reject(error) : resolve(),
          ),
        );

      await service.upsertOne('live', {}, new Date(Date.now() + 1000));
      await service.upsertOne('expired', {}, past);
      await touch('live');
      await touch('expired');
      await touch('missing');

      const live = await repository(SessionEntity).findOneBy({ sid: 'live' });
      expect(live!.expiresAt).toEqual(expires);
      expect(await service.readOne('expired')).toBeNull();
      expect(await service.readOne('missing')).toBeNull();
    });
  });

  describe('OAuth refresh lock', () => {
    let id: string;

    beforeEach(async () => {
      id = await realIntegrationId((await realGrant()).userId);
    });

    it('only one of many simultaneous callers gets it', async () => {
      const lock = get(OauthRefreshLockService);
      const results = await Promise.all(
        Array.from({ length: 20 }, () => lock.acquireOne(id, randomUUID(), 30)),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('only its holder can release it', async () => {
      const lock = get(OauthRefreshLockService);
      const owner = randomUUID();
      await lock.acquireOne(id, owner, 30);

      await lock.releaseOne(id, randomUUID());
      expect(await lock.readOwner(id)).toBe(owner);
      await lock.releaseOne(id, owner);
      expect(await lock.readOwner(id)).toBeNull();
    });

    it('an expired lock is free, and only one caller can take it over', async () => {
      const lock = get(OauthRefreshLockService);
      const first = randomUUID();
      await lock.acquireOne(id, first, 30);
      await repository(OauthRefreshLockEntity).update(
        { userIntegrationId: id },
        { expiresAt: past },
      );
      expect(await lock.readOwner(id)).toBeNull();

      const results = await Promise.all(
        Array.from({ length: 20 }, () => lock.acquireOne(id, randomUUID(), 30)),
      );
      expect(results.filter(Boolean)).toHaveLength(1);

      // The previous holder finishing late doesn't release the new one.
      await lock.releaseOne(id, first);
      expect(await lock.readOwner(id)).not.toBeNull();
    });
  });

  describe('authorization codes', () => {
    let payload: Parameters<OauthCodeService['issueOne']>[0];

    beforeEach(async () => {
      payload = {
        ...(await realGrant()),
        redirectUri: 'http://localhost/callback',
        codeChallenge: 'challenge',
        codeChallengeMethod: 'S256',
        resource: 'http://localhost/mcp',
      };
    });

    it('redeems to exactly what was issued, once', async () => {
      const codes = get(OauthCodeService);
      const code = await codes.issueOne(payload);

      expect(await codes.redeemOne(code)).toEqual(payload);
      expect(await codes.redeemOne(code)).toBeNull();
      expect(await codes.redeemOne('never-issued')).toBeNull();
    });

    it('only one of many simultaneous redemptions succeeds', async () => {
      const codes = get(OauthCodeService);
      const code = await codes.issueOne(payload);

      const results = await Promise.all(
        Array.from({ length: 20 }, () => codes.redeemOne(code)),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('an expired code is rejected', async () => {
      const codes = get(OauthCodeService);
      const code = await codes.issueOne(payload);
      await repository(OauthCodeEntity).update({ code }, { expiresAt: past });

      expect(await codes.redeemOne(code)).toBeNull();
    });
  });

  describe('MCP tokens', () => {
    const issue = async () => {
      const grant = await realGrant();
      const access = await get(OauthAccessTokenService).issueOne(grant);
      const refresh = await get(OauthRefreshTokenService).issueOne({
        ...grant,
        accessTokenId: access.accessToken.id,
      });
      return { grant, access, refresh };
    };

    it('an access token validates until it is revoked', async () => {
      const service = get(OauthAccessTokenService);
      const { grant, access } = await issue();

      // With the organization its consent was given for (Trello ejNdM3Ei)
      expect(await service.validateOne(access.token)).toEqual({
        ...grant,
        organizationId: expect.any(String),
      });
      await service.revokeOne(systemCaller('test'), access.accessToken.id);
      expect(await service.validateOne(access.token)).toBeNull();
      expect(await service.validateOne('never-issued')).toBeNull();
    });

    it('an expired access token is rejected', async () => {
      const { access } = await issue();
      await repository(OauthAccessTokenEntity).update(
        { id: access.accessToken.id },
        { expiresAt: past },
      );

      expect(
        await get(OauthAccessTokenService).validateOne(access.token),
      ).toBeNull();
    });

    it('revoking a consent revokes its access and refresh tokens', async () => {
      const { grant, access, refresh } = await issue();
      await get(OauthAccessTokenService).revokeAllForConsent(
        grant.oauthConsentId,
      );
      await get(OauthRefreshTokenService).revokeAllForConsent(
        grant.oauthConsentId,
      );

      expect(
        await get(OauthAccessTokenService).validateOne(access.token),
      ).toBeNull();
      await expect(
        get(OauthRefreshTokenService).rotateOne(refresh.token),
      ).rejects.toThrow(OauthRefreshTokenInvalidError);
    });

    it('rotating replaces both tokens, and the old refresh token cannot be replayed', async () => {
      const accessTokens = get(OauthAccessTokenService);
      const refreshTokens = get(OauthRefreshTokenService);
      const { access, refresh } = await issue();

      const rotated = await refreshTokens.rotateOne(refresh.token);

      expect(await accessTokens.validateOne(access.token)).toBeNull();
      expect(await accessTokens.validateOne(rotated.accessToken)).toBeTruthy();
      await expect(refreshTokens.rotateOne(refresh.token)).rejects.toThrow(
        OauthRefreshTokenInvalidError,
      );
      await expect(
        refreshTokens.rotateOne(rotated.refreshToken),
      ).resolves.toBeTruthy();
    });

    it('an expired refresh token is rejected', async () => {
      const { refresh } = await issue();
      await repository(OauthRefreshTokenEntity).update(
        { id: refresh.refreshToken.id },
        { expiresAt: past },
      );

      await expect(
        get(OauthRefreshTokenService).rotateOne(refresh.token),
      ).rejects.toThrow(OauthRefreshTokenInvalidError);
    });
  });

  it('cleanup removes only expired sessions, locks and codes', async () => {
    const future = new Date(Date.now() + 60_000);
    const grant = await realGrant();
    for (const [name, expiresAt] of [
      ['old', past],
      ['new', future],
    ] as const) {
      await get(SessionService).upsertOne(name, {}, expiresAt);
      await repository(OauthRefreshLockEntity).insert({
        userIntegrationId: await realIntegrationId(grant.userId),
        lockValue: randomUUID(),
        expiresAt,
      });
      await repository(OauthCodeEntity).insert({
        code: name,
        ...grant,
        redirectUri: '',
        codeChallenge: '',
        codeChallengeMethod: 'S256',
        resource: '',
        expiresAt,
      });
    }
    const cleanup = new ExpiredRowCleanupService(
      get(SessionService),
      get(OauthRefreshLockService),
      get(OauthCodeService),
      { errorWithContext: jest.fn() } as any,
    );

    await cleanup.deleteExpired();

    expect((await repository(SessionEntity).find()).map((r) => r.sid)).toEqual([
      'new',
    ]);
    expect(await repository(OauthRefreshLockEntity).count()).toBe(1);
    expect(
      (await repository(OauthCodeEntity).find()).map((r) => r.code),
    ).toEqual(['new']);
  });
});
