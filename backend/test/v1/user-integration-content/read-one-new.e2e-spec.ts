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
  let content: any;

  const mockUserData = {
    name: 'test',
    email: 'test-read-one-new-uic@test.com',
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
    content = await REPOSITORIES.userIntegrationContent.save(
      REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'gmail',
        externalId: 'gmail-789',
        content: { subject: 'Test Email for ReadOne' },
      }),
    );
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  describe('GET /v1/user-integration-content/:id', () => {
    it('(success) should return a single piece of integration content', async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/user-integration-content/${content.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('userIntegrationContent.readOne');
      const result = response.body.result;
      expect(result.id).toBe(content.id);
      expect(result.userId).toBe(user.id);
      expect(result.content.subject).toBe('Test Email for ReadOne');
    });

    it('(error) should return 404 for non-existent content', async () => {
      const nonExistentId = '00000000-0000-0000-0000-000000000000';
      await request(app.getHttpServer())
        .get(`/v1/user-integration-content/${nonExistentId}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(error) should return 404 if trying to access another user content', async () => {
      // Create a second user and content
      const anotherUser = await REPOSITORIES.user.save(
        REPOSITORIES.user.create({
          name: 'another',
          email: 'another-new-uic@test.com',
          password: 'password',
        }),
      );
      const anotherIntegration = await REPOSITORIES.userIntegration.save(
        REPOSITORIES.userIntegration.create({
          userId: anotherUser.id,
          integrationId: 'gmail',
          integrationDomain: 'gmail',
        }),
      );
      const anotherContent = await REPOSITORIES.userIntegrationContent.save(
        REPOSITORIES.userIntegrationContent.create({
          userId: anotherUser.id,
          userIntegrationId: anotherIntegration.id,
          integrationDomain: 'gmail',
          externalId: 'another-123',
          content: { subject: 'Another User Email' },
        }),
      );

      // Try to access the second user's content with the first user's cookie
      await request(app.getHttpServer())
        .get(`/v1/user-integration-content/${anotherContent.id}`)
        .set('Cookie', cookie)
        .expect(404); // The service logic should not find it for the current user
    });

    it('(error) should return 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .get(`/v1/user-integration-content/${content.id}`)
        .expect(403);
    });
  });
});
