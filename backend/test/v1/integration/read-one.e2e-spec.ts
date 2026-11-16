import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

describe('IntegrationController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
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

  describe('GET /v1/integration/:domain', () => {
    beforeEach(async () => {
      const values = await createUserAndSessionCookie({
        options: options,
        user: userMock.user,
      });
      cookie = values.cookie;
    });

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) returns details for a specific integration', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration/hello-world')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('integration.readOne');

      expect(response.body.result.domain).toBe('hello-world');
      expect(response.body.result.name).toBe('Hello World');
      expect(response.body.result.description).toBeDefined();
      expect(response.body.result.version).toBeDefined();
    });

    it('(error) throws 404 for a non-existent integration', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration/nonexistent')
        .set('Cookie', cookie)
        .expect(404);

      expect(response.body.message).toBe(
        "Integration with domain 'nonexistent' not found",
      );
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/integration/hello-world')
        .expect(403);
    });
  });
});
