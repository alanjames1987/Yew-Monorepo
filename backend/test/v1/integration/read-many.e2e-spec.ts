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

      // More integrations than fit on a page
      expect(response.body.pagination.total).toBeGreaterThan(10);
      expect(response.body.results).toHaveLength(10);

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

      const integration = response.body.results[0];
      expect(integration.name).toBe('Hello World');
      expect(integration.description).toBeDefined();
      expect(integration.version).toBeDefined();
      expect(integration.availability).toEqual({ available: true });
      expect(integration.notice.title).toBe('For testing only');
      expect(integration.edition).toBe('community');
    });

    it('(success) sorts by name, A to Z, by default and on request', async () => {
      const names = async (query: string): Promise<string[]> => {
        const response = await request(app.getHttpServer())
          .get(`/v1/integration?limit=100${query}`)
          .set('Cookie', cookie)
          .expect(200);
        return response.body.results.map((result: { name: string }) => {
          return result.name;
        });
      };
      const byName = (list: string[]): string[] => {
        return [...list].sort((a, b) => {
          return a.localeCompare(b, 'en', { sensitivity: 'base' });
        });
      };

      const defaultOrder = await names('');
      expect(defaultOrder.length).toBeGreaterThan(10);
      expect(defaultOrder).toEqual(byName(defaultOrder));

      expect(await names('&sortKey=name&sortValue=asc')).toEqual(defaultOrder);
      expect(await names('&sortKey=name&sortValue=desc')).toEqual(
        [...defaultOrder].reverse(),
      );
    });

    it('(success) pages through every integration once, in name order', async () => {
      const all = await request(app.getHttpServer())
        .get('/v1/integration?limit=100')
        .set('Cookie', cookie)
        .expect(200);
      const paged: string[] = [];
      for (let skip = 0; skip < all.body.pagination.total; skip += 10) {
        const page = await request(app.getHttpServer())
          .get(`/v1/integration?skip=${skip}&limit=10`)
          .set('Cookie', cookie)
          .expect(200);
        paged.push(
          ...page.body.results.map((result: { domain: string }) => {
            return result.domain;
          }),
        );
      }
      expect(paged).toEqual(
        all.body.results.map((result: { domain: string }) => {
          return result.domain;
        }),
      );
    });

    it('(success) q matches name, description and domain, ignoring case', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?q=HELLO%20wor')
        .set('Cookie', cookie)
        .expect(200);
      expect(
        response.body.results.map((result: { domain: string }) => {
          return result.domain;
        }),
      ).toContain('hello-world');
    });

    it('(error) 400 for a sortKey it does not sort on', async () => {
      await request(app.getHttpServer())
        .get('/v1/integration?sortKey=description&sortValue=asc')
        .set('Cookie', cookie)
        .expect(400);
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

    // Immich's manifest says "hidden": true
    it('(success) leaves a hidden integration out of the list and searches', async () => {
      const all = await request(app.getHttpServer())
        .get('/v1/integration?limit=100')
        .set('Cookie', cookie)
        .expect(200);
      const domains = all.body.results.map((r: any) => r.domain);
      expect(domains).not.toContain('immich');
      expect(domains).toContain('hello-world');
      expect(all.body.pagination.total).toBe(domains.length);

      const searched = await request(app.getHttpServer())
        .get('/v1/integration?q=immich')
        .set('Cookie', cookie)
        .expect(200);
      expect(searched.body.pagination.total).toBe(0);
    });

    it('(success) still returns a hidden integration asked for by domain', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?inDomains[]=immich&inDomains[]=hello-world')
        .set('Cookie', cookie)
        .expect(200);

      const domains = response.body.results.map((r: any) => r.domain).sort();
      expect(domains).toEqual(['hello-world', 'immich']);
    });

    it('(success) a search matches keywords, such as the vendor', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?q=Atlassian&limit=100')
        .set('Cookie', cookie)
        .expect(200);

      const domains = response.body.results.map((r: any) => r.domain).sort();
      expect(domains).toEqual(['confluence', 'jira', 'trello']);
      const jira = response.body.results.find((r: any) => r.domain === 'jira');
      expect(jira.keywords).toContain('atlassian');
    });

    // The website lists the integrations from here
    it('(success) answers without signing in, with each category', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/integration?limit=100')
        .expect(200);

      const gmail = response.body.results.find((r: any) => {
        return r.domain === 'gmail';
      });
      expect(gmail).toMatchObject({
        name: 'Gmail',
        description: 'Your email in Gmail',
        category: 'email',
      });
      expect(
        response.body.results.map((r: any) => {
          return r.domain;
        }),
      ).not.toContain('immich');
      response.body.results.forEach((r: any) => {
        expect(r.category).toEqual(expect.any(String));
      });
    });
  });
});
