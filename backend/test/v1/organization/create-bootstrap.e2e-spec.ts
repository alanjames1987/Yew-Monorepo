import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';

// First run (Trello 03zrcDkj): the first account is created and logged in,
// then it names the first organization and joins it with `*`.
describe('First run (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

  const firstUser = {
    name: 'First User',
    email: 'first@test.com',
    password: 'password',
  };

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function query(sql: string, parameters: unknown[] = []) {
    return options.dataSource.query(sql, parameters);
  }

  // The first account; returns its session cookie
  async function createFirstUser(): Promise<{ id: string; cookie: string }> {
    const res = await request(app.getHttpServer())
      .post('/v1/user/bootstrap')
      .send(firstUser)
      .expect(201);
    return { id: res.body.result.id, cookie: res.headers['set-cookie'][0] };
  }

  function createOrganization(cookie: string | null, name = 'Acme') {
    const req = request(app.getHttpServer())
      .post('/v1/organization/bootstrap')
      .send({ name });
    return cookie ? req.set('Cookie', cookie) : req;
  }

  it('logs the first account in, in no organization yet', async () => {
    const { id, cookie } = await createFirstUser();

    const me = await request(app.getHttpServer())
      .get('/v1/user/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.result.id).toBe(id);
    expect(await query('SELECT id FROM organization_user')).toHaveLength(0);
  });

  it('reports whether the first organization can be created', async () => {
    const { cookie } = await createFirstUser();

    const before = await request(app.getHttpServer())
      .get('/v1/organization/bootstrap-status')
      .expect(200);
    expect(before.body.operation).toBe('organization.readBootstrapStatus');
    expect(before.body.result.canCreateFirstOrganization).toBe(true);

    await createOrganization(cookie).expect(201);

    const after = await request(app.getHttpServer())
      .get('/v1/organization/bootstrap-status')
      .expect(200);
    expect(after.body.result.canCreateFirstOrganization).toBe(false);
  });

  it('needs the first account to be logged in', async () => {
    await createFirstUser();
    await createOrganization(null).expect(403);
    expect(await query('SELECT id FROM organization')).toHaveLength(0);
  });

  it('creates the default organization, owned by the account, so it holds *', async () => {
    const { id, cookie } = await createFirstUser();

    const res = await createOrganization(cookie, ' Acme ').expect(201);
    const organization = res.body.result;

    expect(res.body.operation).toBe('organization.createBootstrap');
    expect(organization).toMatchObject({ name: 'Acme', isDefault: true });
    expect(
      await query(
        'SELECT name, is_default FROM team WHERE organization_id = $1 ORDER BY name',
        [organization.id],
      ),
    ).toEqual([{ name: 'Main', is_default: true }]);
    expect(
      await query('SELECT organization_id, user_id FROM organization_user'),
    ).toEqual([{ organization_id: organization.id, user_id: id }]);
    expect(
      await query(
        `SELECT team.name, team_user.user_id FROM team_user
         JOIN team ON team.id = team_user.team_id ORDER BY team.name`,
      ),
    ).toEqual([{ name: 'Main', user_id: id }]);
    // It owns it, which is what lets it do everything (`*`), with no grant
    expect(organization.ownerUserId).toBe(id);
    expect(await query('SELECT permission FROM organization_grant')).toEqual(
      [],
    );
    const me = await request(app.getHttpServer())
      .get('/v1/user/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.permissions).toContain('*');
  });

  it('refuses once any organization exists', async () => {
    const { cookie } = await createFirstUser();
    await createOrganization(cookie).expect(201);

    const res = await createOrganization(cookie, 'Second').expect(409);
    expect(res.body.code).toBe('FIRST_ORGANIZATION_ALREADY_CREATED');
  });

  it('lets only one of two parallel requests create it', async () => {
    const { cookie } = await createFirstUser();

    const statuses = (
      await Promise.all([
        createOrganization(cookie, 'A'),
        createOrganization(cookie, 'B'),
      ])
    )
      .map((res) => res.status)
      .sort();

    expect(statuses).toEqual([201, 409]);
    expect(await query('SELECT id FROM organization')).toHaveLength(1);
  });
});
