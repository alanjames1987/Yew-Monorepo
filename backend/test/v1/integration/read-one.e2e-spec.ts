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
      // No checkAvailability() means it can always run.
      expect(response.body.result.availability).toEqual({ available: true });
    });

    it("(success) returns the manifest's notice, and none when there isn't one", async () => {
      const helloWorld = await request(app.getHttpServer())
        .get('/v1/integration/hello-world')
        .set('Cookie', cookie)
        .expect(200);

      // Hello World's manifest marks it as testing-only - informational,
      // so it still reports as available.
      expect(helloWorld.body.result.notice.title).toBe('For testing only');
      expect(helloWorld.body.result.notice.message).toEqual(expect.any(String));
      expect(helloWorld.body.result.availability).toEqual({ available: true });

      const ftp = await request(app.getHttpServer())
        .get('/v1/integration/ftp')
        .set('Cookie', cookie)
        .expect(200);

      expect(ftp.body.result.notice).toBeUndefined();
    });

    it("(success) reports an integration's availability from its checkAvailability()", async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration/crawler')
        .set('Cookie', cookie)
        .expect(200);

      // The crawler's result depends on whether this environment has a
      // headless browser running, so check the shape, not the answer.
      const { availability } = response.body.result;
      expect(typeof availability.available).toBe('boolean');
      if (!availability.available) {
        expect(availability.title).toEqual(expect.any(String));
        expect(availability.docsUrl).toContain('/add-ons/web-crawler');
      }
    });

    it('(success) says how each integration signs in', async () => {
      const authTypeOf = async (domain: string): Promise<string> => {
        const response = await request(app.getHttpServer())
          .get(`/v1/integration/${domain}`)
          .set('Cookie', cookie)
          .expect(200);
        return response.body.result.authType;
      };
      expect(await authTypeOf('hello-world')).toBe('credentials');
      expect(await authTypeOf('gitea-issues')).toBe('credentials');
      expect(await authTypeOf('dropbox')).toBe('oauth');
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

    it('(success) answers without signing in', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration/gmail')
        .expect(200);

      expect(response.body.result).toMatchObject({
        domain: 'gmail',
        category: 'email',
      });
    });
  });
});
