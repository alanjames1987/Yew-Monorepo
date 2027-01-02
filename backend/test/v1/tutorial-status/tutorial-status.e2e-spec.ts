import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';
import { OrganizationService } from '../../../src/v1/organization/organization.service';

describe('TutorialStatusController (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let userId: string;

  const NON_EXISTENT_ID = '00000000-0000-0000-0000-000000000000';

  function create(body: any, as = cookie) {
    return request(app.getHttpServer())
      .post('/v1/tutorial-status')
      .set('Cookie', as)
      .send(body);
  }

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
    userId = values.user.id;
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  describe('POST /v1/tutorial-status', () => {
    it('(success) creates with default status and null lastStep', async () => {
      const response = await create({
        tutorialName: 'firstTimeSetup',
      }).expect(201);

      expect(response.body.operation).toBe('tutorialStatus.createOne');
      expect(response.body.result).toMatchObject({
        tutorialName: 'firstTimeSetup',
        lastStep: null,
        status: 'in_progress',
      });
      expect(response.body.result.id).toBeDefined();
    });

    it('(success) creates with an explicit lastStep and status', async () => {
      const response = await create({
        tutorialName: 'firstTimeSetup',
        lastStep: 'welcome',
        status: 'completed',
      }).expect(201);

      expect(response.body.result).toMatchObject({
        lastStep: 'welcome',
        status: 'completed',
      });
    });

    it('(error) 409 for a duplicate (user, tutorialName)', async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);

      await create({ tutorialName: 'firstTimeSetup' }).expect(409);
    });

    it('(success) the same tutorialName is fine for a different user', async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);

      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });

      await create({ tutorialName: 'firstTimeSetup' }, other.cookie).expect(
        201,
      );
    });

    it('(error) 400 when tutorialName is missing', async () => {
      await create({}).expect(400);
    });

    it('(error) 400 for an invalid status', async () => {
      await create({
        tutorialName: 'firstTimeSetup',
        status: 'not-a-status',
      }).expect(400);
    });

    it('(error) 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .post('/v1/tutorial-status')
        .send({ tutorialName: 'firstTimeSetup' })
        .expect(403);
    });
  });

  describe('GET /v1/tutorial-status', () => {
    it("(success) lists only the caller's rows", async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);

      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await create({ tutorialName: 'firstTimeSetup' }, other.cookie).expect(
        201,
      );

      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('tutorialStatus.readMany');
      expect(response.body.pagination.total).toBe(1);
      expect(response.body.results).toHaveLength(1);
    });

    it('(success) filters by inStatus', async () => {
      await create({
        tutorialName: 'firstTimeSetup',
        status: 'completed',
      }).expect(201);
      await create({ tutorialName: 'secondTutorial' }).expect(201);

      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status')
        // Bracket notation, not .query({ inStatus: [...] }) - supertest
        // serializes the latter as a bare "inStatus=completed" with no
        // brackets, which the extended qs parser (see main.ts) treats as
        // a single string, failing the DTO's @IsArray().
        .query('inStatus[]=completed')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].tutorialName).toBe('firstTimeSetup');
    });

    it('(success) filters by ninStatus', async () => {
      await create({
        tutorialName: 'firstTimeSetup',
        status: 'completed',
      }).expect(201);
      await create({ tutorialName: 'secondTutorial' }).expect(201);

      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status')
        .query('ninStatus[]=completed')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].tutorialName).toBe('secondTutorial');
    });

    it('(success) filters by inTutorialName', async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);
      await create({ tutorialName: 'secondTutorial' }).expect(201);

      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status')
        .query('inTutorialName[]=secondTutorial')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].tutorialName).toBe('secondTutorial');
    });
  });

  describe('GET /v1/tutorial-status/me', () => {
    it('(success) returns an empty array for a user with no rows', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status/me')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('tutorialStatus.readMe');
      expect(response.body.results).toEqual([]);
    });

    it("(success) returns all of the caller's rows, unpaginated", async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);
      await create({ tutorialName: 'secondTutorial' }).expect(201);

      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await create({ tutorialName: 'firstTimeSetup' }, other.cookie).expect(
        201,
      );

      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status/me')
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.results).toHaveLength(2);
    });

    it('(error) 403 if not authenticated', async () => {
      await request(app.getHttpServer())
        .get('/v1/tutorial-status/me')
        .expect(403);
    });
  });

  describe('GET /v1/tutorial-status/:id', () => {
    it('(success) reads one row', async () => {
      const created = await create({
        tutorialName: 'firstTimeSetup',
      }).expect(201);

      const response = await request(app.getHttpServer())
        .get(`/v1/tutorial-status/${created.body.result.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.operation).toBe('tutorialStatus.readOne');
      expect(response.body.result.id).toBe(created.body.result.id);
    });

    it('(error) 404 for a non-existent row', async () => {
      await request(app.getHttpServer())
        .get(`/v1/tutorial-status/${NON_EXISTENT_ID}`)
        .set('Cookie', cookie)
        .expect(404);
    });

    it("(error) 404 for another user's row", async () => {
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      const created = await create(
        { tutorialName: 'firstTimeSetup' },
        other.cookie,
      ).expect(201);

      await request(app.getHttpServer())
        .get(`/v1/tutorial-status/${created.body.result.id}`)
        .set('Cookie', cookie)
        .expect(404);
    });
  });

  describe('PATCH /v1/tutorial-status/:tutorialName', () => {
    it('(success) updates lastStep without changing status', async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);

      const response = await request(app.getHttpServer())
        .patch('/v1/tutorial-status/firstTimeSetup')
        .set('Cookie', cookie)
        .send({ lastStep: 'connect-integration' })
        .expect(200);

      expect(response.body.operation).toBe('tutorialStatus.updateOne');
      expect(response.body.result).toMatchObject({
        lastStep: 'connect-integration',
        status: 'in_progress',
      });
    });

    it('(success) updates status only', async () => {
      await create({
        tutorialName: 'firstTimeSetup',
        lastStep: 'welcome',
      }).expect(201);

      const response = await request(app.getHttpServer())
        .patch('/v1/tutorial-status/firstTimeSetup')
        .set('Cookie', cookie)
        .send({ status: 'completed' })
        .expect(200);

      expect(response.body.result).toMatchObject({
        lastStep: 'welcome',
        status: 'completed',
      });
    });

    it('(success) clears lastStep with null', async () => {
      await create({
        tutorialName: 'firstTimeSetup',
        lastStep: 'welcome',
      }).expect(201);

      const response = await request(app.getHttpServer())
        .patch('/v1/tutorial-status/firstTimeSetup')
        .set('Cookie', cookie)
        .send({ lastStep: null })
        .expect(200);

      expect(response.body.result.lastStep).toBeNull();
    });

    it('(error) 404 for a tutorialName with no row yet', async () => {
      await request(app.getHttpServer())
        .patch('/v1/tutorial-status/neverStarted')
        .set('Cookie', cookie)
        .send({ status: 'completed' })
        .expect(404);
    });

    it("(error) 404 - can't patch another user's row via the same tutorialName", async () => {
      const other = await createUserAndSessionCookie({
        options,
        user: userMock.user2,
      });
      await create({ tutorialName: 'firstTimeSetup' }, other.cookie).expect(
        201,
      );

      await request(app.getHttpServer())
        .patch('/v1/tutorial-status/firstTimeSetup')
        .set('Cookie', cookie)
        .send({ status: 'completed' })
        .expect(404);
    });

    it('(error) 403 if not authenticated', async () => {
      await create({ tutorialName: 'firstTimeSetup' }).expect(201);

      await request(app.getHttpServer())
        .patch('/v1/tutorial-status/firstTimeSetup')
        .send({ status: 'completed' })
        .expect(403);
    });
  });

  // Progress is the person's own, the same in every organization they're in
  describe('per person, not per organization', () => {
    it('(success) skipping in one organization counts in every other', async () => {
      const defaultId = await defaultOrganizationId(options.dataSource);
      const acme = await app
        .get(OrganizationService)
        .createOne({ userId, name: 'Acme' });

      await request(app.getHttpServer())
        .post(`/v1/tutorial-status?organizationId=${defaultId}`)
        .set('Cookie', cookie)
        .send({ tutorialName: 'firstTimeSetup' })
        .expect(201);
      await request(app.getHttpServer())
        .patch(`/v1/tutorial-status/firstTimeSetup?organizationId=${defaultId}`)
        .set('Cookie', cookie)
        .send({ status: 'skipped' })
        .expect(200);

      const inAcme = await request(app.getHttpServer())
        .get(`/v1/tutorial-status/me?organizationId=${acme.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(inAcme.body.results).toHaveLength(1);
      expect(inAcme.body.results[0]).toMatchObject({
        tutorialName: 'firstTimeSetup',
        status: 'skipped',
      });

      // Starting it again in the other organization is the same row
      await request(app.getHttpServer())
        .post(`/v1/tutorial-status?organizationId=${acme.id}`)
        .set('Cookie', cookie)
        .send({ tutorialName: 'firstTimeSetup' })
        .expect(409);
    });

    it('(success) reads with no organization named, for someone in several', async () => {
      await app.get(OrganizationService).createOne({ userId, name: 'Acme' });
      await create({
        tutorialName: 'firstTimeSetup',
        status: 'completed',
      }).expect(201);

      const response = await request(app.getHttpServer())
        .get('/v1/tutorial-status/me')
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body.results).toHaveLength(1);
      expect(response.body.results[0].status).toBe('completed');
    });

    it("(success) ignores an organizationId the caller isn't in", async () => {
      await create({
        tutorialName: 'firstTimeSetup',
        status: 'skipped',
      }).expect(201);

      const response = await request(app.getHttpServer())
        .get(
          '/v1/tutorial-status/me?organizationId=00000000-0000-0000-0000-000000000000',
        )
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body.results[0].status).toBe('skipped');
    });
  });
});
