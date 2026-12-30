import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';
import { shareWithMain } from '../../util/as-member';

import { App, firstOrganizationOf } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import { UserIntegrationSyncStatus } from '../../../src/v1/user-integration/entities/user-integration.entity';
import { IntegrationConfigEntity } from '../../../src/v1/integration-config/entities/integration-config.entity';

describe('UserIntegration OAuth Reauth (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let user;
  let cookie;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('OAuth Re-authentication Flow', () => {
    let userIntegrationId: string;
    let contentId: string;

    beforeEach(async () => {
      // Create user and session
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
      user = values.user;

      // Create a user integration with initial credentials
      const integration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'gmail',
          credentials: {
            accessToken: 'old-access-token',
            refreshToken: 'old-refresh-token',
          },
          config: {},
          syncStatus: UserIntegrationSyncStatus.ACTIVE,
          pollIntervalMinutes: 15,
          syncState: {},
        }),
      );
      userIntegrationId = integration.id;

      // Gmail's OAuth clientId/clientSecret now come from the user's
      // integration_config row (X3rgINAD) - there is no environment fallback
      // anymore, and generateAuthorizationUrl() throws without them. Seed one
      // so the reauth-url endpoint can actually build a URL.
      const integrationConfigRepository = options.dataSource.getRepository(
        IntegrationConfigEntity,
      );
      await integrationConfigRepository.save(
        integrationConfigRepository.create({
          userId: user.id,
          organizationId: await firstOrganizationOf(
            options.dataSource,
            user.id,
          ),
          integrationDomain: 'gmail',
          credentials: {
            clientId: 'test-google-client-id',
            clientSecret: 'test-google-client-secret',
          },
        }),
      );

      // Create some content linked to this integration
      const content = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: integration.id,
          integrationDomain: 'gmail',
          content: {
            subject: 'Test Email',
            from: 'test@example.com',
          },
          externalId: 'email-123',
          externalTimestamp: new Date(),
          searchableText: 'Test Email from test@example.com',
        }),
      );
      contentId = content.id;
    });

    afterEach(async () => {
      await App.clearDatabase();
    });

    // generateAuthorizationUrl() (src/integration/gmail/src/main.ts) builds a
    // URL string locally via google.auth.OAuth2 - it never calls out to
    // Google - but it now reads clientId/clientSecret from the user's
    // integration_config (seeded in beforeEach above), not from env.
    it('successfully gets reauth URL for REAUTH_REQUIRED integration', async () => {
      // Mark integration as requiring reauth
      await options.REPOSITORIES.userIntegration.update(
        { id: userIntegrationId },
        { syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED },
      );

      // Get reauth URL
      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegrationId}/reauth-url`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.url).toBeDefined();
      expect(response.body.url).toContain('https://');
      expect(response.body.url).toContain('oauth');
    });

    // Same as above - generateAuthorizationUrl() builds the URL from the
    // integration_config clientId/clientSecret seeded in beforeEach.
    it('allows reauth URL even if not in REAUTH_REQUIRED status', async () => {
      // Integration is still ACTIVE (user might want to manually reauth)
      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegrationId}/reauth-url`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.url).toBeDefined();
      expect(response.body.url).toContain('https://');
    });

    it("returns a reauth URL for another organization member's integration", async () => {
      // Create another user
      const user2 = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create({
          name: 'test2',
          email: 'test2@test.com',
          password: 'password',
        }),
      );

      // Create integration for user2
      const integration2 = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user2.id,
          integrationDomain: 'gmail',
          credentials: { accessToken: 'token' },
          config: {},
          syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED,
          pollIntervalMinutes: 15,
          syncState: {},
        }),
      );
      await shareWithMain(options.dataSource, integration2.id);

      // Anyone in the organization can act on its integrations for now
      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration/${integration2.id}/reauth-url`)
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body.url).toContain('https://');
    });

    it('rejects reauth URL for non-existent integration', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';

      await request(app.getHttpServer())
        .get(`/v1/user-integration/${fakeId}/reauth-url`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('400, not 500, for an integration that signs in with a token', async () => {
      const tokenIntegration = await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED,
        }),
      );

      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration/${tokenIntegration.id}/reauth-url`)
        .set('Cookie', cookie)
        .expect(400);
      expect(JSON.stringify(response.body)).toContain(
        "doesn't sign in with OAuth",
      );
    });

    it('rejects reauth URL when not authenticated', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-integration/${userIntegrationId}/reauth-url`)
        .expect(403);
    });

    it('verifies content relationships preserved after reauth status change', async () => {
      // Mark integration as requiring reauth
      await options.REPOSITORIES.userIntegration.update(
        { id: userIntegrationId },
        { syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED },
      );

      // Verify content still exists and is linked
      const content = await options.REPOSITORIES.userIntegrationContent.findOne(
        {
          where: { id: contentId },
        },
      );

      expect(content).toBeDefined();
      expect(content.userIntegrationId).toBe(userIntegrationId);
      expect(content.content).toEqual({
        subject: 'Test Email',
        from: 'test@example.com',
      });

      // Verify we can query content by integration
      const contents = await options.REPOSITORIES.userIntegrationContent.find({
        where: { userIntegrationId },
      });

      expect(contents.length).toBe(1);
      expect(contents[0].id).toBe(contentId);
    });

    it('updates syncStatus back to ACTIVE when credentials updated', async () => {
      // Mark integration as requiring reauth
      await options.REPOSITORIES.userIntegration.update(
        { id: userIntegrationId },
        { syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED },
      );

      // Verify it's in REAUTH_REQUIRED state
      let integration = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: userIntegrationId },
      });
      expect(integration.syncStatus).toBe(
        UserIntegrationSyncStatus.REAUTH_REQUIRED,
      );

      // Simulate updating credentials (what callback would do)
      await options.REPOSITORIES.userIntegration.update(
        { id: userIntegrationId },
        {
          credentials: {
            accessToken: 'new-access-token',
            refreshToken: 'new-refresh-token',
          },
          syncStatus: UserIntegrationSyncStatus.ACTIVE,
        },
      );

      // Verify it's back to ACTIVE
      integration = await options.REPOSITORIES.userIntegration.findOne({
        where: { id: userIntegrationId },
      });
      expect(integration.syncStatus).toBe(UserIntegrationSyncStatus.ACTIVE);
      expect(integration.credentials.accessToken).toBe('new-access-token');
      expect(integration.credentials.refreshToken).toBe('new-refresh-token');

      // Verify content is still intact
      const content = await options.REPOSITORIES.userIntegrationContent.findOne(
        {
          where: { id: contentId },
        },
      );
      expect(content).toBeDefined();
      expect(content.userIntegrationId).toBe(userIntegrationId);
    });

    it('lists integration with REAUTH_REQUIRED status in readMany', async () => {
      // Mark integration as requiring reauth
      await options.REPOSITORIES.userIntegration.update(
        { id: userIntegrationId },
        { syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED },
      );

      // List integrations
      const response = await request(app.getHttpServer())
        .get('/v1/user-integration')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].id).toBe(userIntegrationId);
      expect(response.body.results[0].syncStatus).toBe(
        UserIntegrationSyncStatus.REAUTH_REQUIRED,
      );
    });

    // Was failing with count 3 instead of 1 - not test data bleed as
    // originally suspected. UserIntegrationReadManyQueryDTO never declared
    // a syncStatus field, so the global ValidationPipe's whitelist: true
    // silently stripped ?syncStatus=... before it reached the service,
    // even though UserIntegrationService.readMany's own filter logic for
    // it was already correct. Fixed by adding the field to the DTO.
    it('filters integrations by REAUTH_REQUIRED syncStatus', async () => {
      // Create additional integrations with different statuses
      await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'slack',
          credentials: { token: 'slack-token' },
          config: {},
          syncStatus: UserIntegrationSyncStatus.ACTIVE,
          pollIntervalMinutes: 15,
          syncState: {},
        }),
      );

      await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'drive',
          credentials: { token: 'drive-token' },
          config: {},
          syncStatus: UserIntegrationSyncStatus.ERROR,
          pollIntervalMinutes: 15,
          syncState: {},
        }),
      );

      // Mark gmail integration as requiring reauth
      await options.REPOSITORIES.userIntegration.update(
        { id: userIntegrationId },
        { syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED },
      );

      // Filter by REAUTH_REQUIRED status
      const response = await request(app.getHttpServer())
        .get('/v1/user-integration')
        .query({ syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED })
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results[0].integrationDomain).toBe('gmail');
      expect(response.body.results[0].syncStatus).toBe(
        UserIntegrationSyncStatus.REAUTH_REQUIRED,
      );
    });
  });
});
