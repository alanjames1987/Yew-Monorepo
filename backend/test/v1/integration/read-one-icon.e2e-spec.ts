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

  describe('GET /v1/integration/:domain/icon.png', () => {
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

    it('(success)', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration/hello-world/icon.png')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.headers['content-type']).toBe('image/png');
      expect(response.body).toBeInstanceOf(Buffer);
      expect(response.body.length).toBeGreaterThan(0);
    });

    it('(error) throws 404 error for ', async () => {
      await request(app.getHttpServer())
        .get('/v1/integration/nonexistent/icon.png')
        .set('Cookie', cookie)
        .expect(404);
    });

    it('(success) answers without signing in', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration/gmail/icon.png')
        .expect(200);

      expect(response.headers['content-type']).toBe('image/png');
    });
  });
});
