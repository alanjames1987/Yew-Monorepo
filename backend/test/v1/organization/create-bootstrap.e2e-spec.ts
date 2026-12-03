import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';

// First run: the first organization, then the first account in it with `*`
// (Trello jvDLQgTu). Both endpoints work without a login and only once.
describe('Organization bootstrap (e2e)', () => {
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

  function createOrganization(name = 'Acme') {
    return request(app.getHttpServer())
      .post('/v1/organization/bootstrap')
      .send({ name });
  }

  function createUser() {
    return request(app.getHttpServer())
      .post('/v1/user/bootstrap')
      .send(firstUser);
  }

  it('reports whether the first organization can be created', async () => {
    const before = await request(app.getHttpServer())
      .get('/v1/organization/bootstrap-status')
      .expect(200);
    expect(before.body.operation).toBe('organization.readBootstrapStatus');
    expect(before.body.result.canCreateFirstOrganization).toBe(true);

    await createOrganization().expect(201);

    const after = await request(app.getHttpServer())
      .get('/v1/organization/bootstrap-status')
      .expect(200);
    expect(after.body.result.canCreateFirstOrganization).toBe(false);
  });

  it('creates the first organization as the default, with its Main team', async () => {
    const res = await createOrganization(' Acme ').expect(201);

    expect(res.body.operation).toBe('organization.createBootstrap');
    expect(res.body.result).toMatchObject({ name: 'Acme', isDefault: true });
    const teams = await query(
      'SELECT name, is_default FROM team WHERE organization_id = $1',
      [res.body.result.id],
    );
    expect(teams).toEqual([{ name: 'Main', is_default: true }]);
  });

  it('refuses once any organization exists', async () => {
    await createOrganization().expect(201);

    const res = await createOrganization('Second').expect(409);
    expect(res.body.code).toBe('FIRST_ORGANIZATION_ALREADY_CREATED');
  });

  it('lets only one of two parallel requests create it', async () => {
    const statuses = (
      await Promise.all([createOrganization('A'), createOrganization('B')])
    )
      .map((res) => res.status)
      .sort();

    expect(statuses).toEqual([201, 409]);
    expect(await query('SELECT id FROM organization')).toHaveLength(1);
  });

  it('refuses the first account before the first organization', async () => {
    const res = await createUser().expect(409);
    expect(res.body.code).toBe('FIRST_ORGANIZATION_MISSING');
    expect(await query('SELECT id FROM "user"')).toHaveLength(0);
  });

  it('puts the first account in it, on its Main team, with *', async () => {
    const organization = (await createOrganization().expect(201)).body.result;
    const user = (await createUser().expect(201)).body.result;

    expect(
      await query('SELECT organization_id FROM organization_user'),
    ).toEqual([{ organization_id: organization.id }]);
    expect(await query('SELECT user_id FROM team_user')).toEqual([
      { user_id: user.id },
    ]);
    expect(
      await query('SELECT user_id, organization_id, permission FROM "grant"'),
    ).toEqual([
      { user_id: user.id, organization_id: organization.id, permission: '*' },
    ]);
  });
});
