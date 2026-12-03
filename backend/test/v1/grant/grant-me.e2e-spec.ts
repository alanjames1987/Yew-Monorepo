import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

// GET /v1/grant/me: the caller's own grants (Trello jvDLQgTu)
describe('GET /v1/grant/me (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  let myCookie: string;
  let userId: string;
  let otherUserId: string;
  let defaultOrganizationId: string;
  let acmeId: string;
  let acmeTeamId: string;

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
    const me = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    myCookie = me.cookie;
    userId = me.user.id;
    const them = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    otherUserId = them.user.id;

    const [membership] = await query(
      'SELECT organization_id FROM organization_user WHERE user_id = $1',
      [userId],
    );
    defaultOrganizationId = membership.organization_id;

    // A second organization, with me on one of its teams
    const acme = await request(app.getHttpServer())
      .post('/v1/organization')
      .set('Cookie', myCookie)
      .send({ name: 'Acme' })
      .expect(201);
    acmeId = acme.body.result.id;
    const [team] = await query(
      `INSERT INTO team (organization_id, name) VALUES ($1, 'Finance')
       RETURNING id`,
      [acmeId],
    );
    acmeTeamId = team.id;
    await query(
      `INSERT INTO team_user (organization_id, team_id, user_id)
       VALUES ($1, $2, $3)`,
      [acmeId, acmeTeamId, userId],
    );

    // Start without the `*` every test user is given, and the one creating
    // Acme gave me
    await query('DELETE FROM "grant"');

    await grant(userId, defaultOrganizationId, null, '*');
    await grant(userId, null, acmeTeamId, 'embeddingConfig.readMany');
    await grant(otherUserId, defaultOrganizationId, null, '*');
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function query(sql: string, parameters: unknown[] = []) {
    return options.dataSource.query(sql, parameters);
  }

  function grant(
    user: string,
    organizationId: string | null,
    teamId: string | null,
    permission: string,
  ) {
    return query(
      `INSERT INTO "grant" (user_id, organization_id, team_id, permission)
       VALUES ($1, $2, $3, $4)`,
      [user, organizationId, teamId, permission],
    );
  }

  function readMe(querystring = '') {
    return request(app.getHttpServer())
      .get(`/v1/grant/me${querystring}`)
      .set('Cookie', myCookie);
  }

  it('returns only my grants, as stored', async () => {
    const res = await readMe().expect(200);

    expect(res.body.operation).toBe('grant.readMe');
    expect(res.body.pagination.total).toBe(2);
    expect(res.body.results).toEqual([
      expect.objectContaining({
        userId,
        organizationId: defaultOrganizationId,
        teamId: null,
        permission: '*',
      }),
      expect.objectContaining({
        userId,
        organizationId: null,
        teamId: acmeTeamId,
        permission: 'embeddingConfig.readMany',
      }),
    ]);
  });

  it("counts a team grant as in its team's organization", async () => {
    const inAcme = await readMe(`?inOrganizationIds=${acmeId}`).expect(200);
    expect(inAcme.body.results.map((r) => r.permission)).toEqual([
      'embeddingConfig.readMany',
    ]);

    const notAcme = await readMe(`?ninOrganizationIds=${acmeId}`).expect(200);
    expect(notAcme.body.results.map((r) => r.permission)).toEqual(['*']);
  });

  it('pages like every other list', async () => {
    const res = await readMe('?limit=1&skip=1').expect(200);
    expect(res.body.pagination.total).toBe(2);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0].permission).toBe('embeddingConfig.readMany');
  });

  it('rejects a malformed organization id', async () => {
    await readMe('?inOrganizationIds=nope').expect(400);
  });

  it('needs a login', async () => {
    await request(app.getHttpServer()).get('/v1/grant/me').expect(403);
  });
});
