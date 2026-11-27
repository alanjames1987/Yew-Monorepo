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

  describe('GET /v1/integration', () => {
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

    it('(success) no filters', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('integration.readMany');

      expect(response.body.query).toEqual({
        skip: 0,
        limit: 10,
      });

      expect(response.body.pagination.total).toBeGreaterThan(0);

      // check for the known "hello-world" integration
      const integration = response.body.results.find((integration: any) => {
        return integration.domain === 'hello-world';
      });

      expect(integration).toBeDefined();

      expect(integration.name).toBe('Hello World');
      expect(integration.description).toBeDefined();
      expect(integration.version).toBeDefined();
      expect(integration.availability).toEqual({ available: true });
      expect(integration.notice.title).toBe('For testing only');

      for (const result of response.body.results) {
        expect(typeof result.availability.available).toBe('boolean');
      }
    });

    it('(success) filter by q (query)', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?q=hello-world')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      // api unique values

      expect(response.body.operation).toBe('integration.readMany');

      expect(response.body.query).toEqual({
        q: 'hello-world',
        skip: 0,
        limit: 10,
      });

      expect(response.body.pagination.total).toBe(1);

      expect(response.body.results[0].name).toBe('Hello World');
      expect(response.body.results[0].description).toBeDefined();
      expect(response.body.results[0].version).toBeDefined();
    });

    it('(success) filter by inDomains', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?inDomains[]=hello-world')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      expect(response.body.operation).toBe('integration.readMany');

      // Should only return integrations with hello-world domain
      expect(response.body.pagination.total).toBeGreaterThan(0);

      // All returned results must have hello-world as the domain
      const domains = response.body.results.map((r: any) => r.domain);
      expect(domains.every((d: string) => d === 'hello-world')).toBe(true);

      // At least one result should have the Hello World name
      const hasHelloWorld = response.body.results.some(
        (r: any) => r.name === 'Hello World',
      );
      expect(hasHelloWorld).toBe(true);
    });

    it('(success) filter by ninDomains', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?ninDomains[]=hello-world')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();

      expect(response.body.operation).toBe('integration.readMany');

      // None of the results should have hello-world as the domain
      const domains = response.body.results.map((r: any) => r.domain);
      expect(domains.includes('hello-world')).toBe(false);
    });

    it('(error) throws 403 when not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/integration?q=hello-world')
        .expect(403);
    });
  });
});
