import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';
import { App } from '../../util/app.module';
import { UserIntegrationStatus } from '../../../src/v1/user-integration/entities/user-integration.entity';

describe.skip('UserIntegrationContentController (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};
  let user: any;
  let cookie: string;
  let userIntegration: any;

  const mockUserData = {
    name: 'test',
    email: 'test-read-many-uic@test.com',
    password: 'password',
  };

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;
    await App.clearDatabase();

    // Create user and session
    user = await REPOSITORIES.user.save(REPOSITORIES.user.create(mockUserData));
    const sess = await request(app.getHttpServer())
      .post('/v1/user-session')
      .send({
        email: mockUserData.email,
        password: mockUserData.password,
      });
    cookie = sess.headers['set-cookie'][0];

    // Create user integration
    userIntegration = await REPOSITORIES.userIntegration.save(
      REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationId: 'gmail',
        integrationDomain: 'gmail',
        status: UserIntegrationStatus.ACTIVE,
      }),
    );

    // Create mock content
    await REPOSITORIES.userIntegrationContent.save([
      REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'gmail',
        externalId: 'gmail-123',
        content: { subject: 'Test Email 1' },
      }),
      REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'gmail',
        externalId: 'gmail-456',
        content: { subject: 'Test Email 2' },
      }),
    ]);
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user-integration-content', () => {
    it('(success) should return a list of integration content for the user', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('userIntegrationContent.readMany');
      expect(response.body.total).toBe(2);
      expect(response.body.results.length).toBe(2);
      expect(response.body.results[0].content.subject).toBeDefined();
    });

    it('(success) should filter content by integrationDomain', async () => {
      // Create content for another integration to test filtering
      const slackIntegration = await REPOSITORIES.userIntegration.save(
        REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationId: 'slack',
          integrationDomain: 'slack',
          status: UserIntegrationStatus.ACTIVE,
        }),
      );
      await REPOSITORIES.userIntegrationContent.save(
        REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: slackIntegration.id,
          integrationDomain: 'slack',
          externalId: 'slack-123',
          content: { message: 'Test Slack Message' },
        }),
      );

      const response = await request(app.getHttpServer())
        .get('/v1/user-integration-content?inIntegrationDomains[]=gmail')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.total).toBe(2);
      expect(response.body.results.length).toBe(2);
      expect(response.body.results[0].integrationDomain).toBe('gmail');

      // Cleanup the extra content
      await REPOSITORIES.userIntegrationContent.delete({
        userIntegrationId: slackIntegration.id,
      });
      await REPOSITORIES.userIntegration.delete({ id: slackIntegration.id });
    });

    it('(error) should return 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/user-integration-content')
        .expect(403);
    });
  });
});
