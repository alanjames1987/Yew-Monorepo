import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';

// The one way to sign up (Trello BKWs6MvD): an account and the organization it
// owns, in one step. The first account on an install always can, and its
// organization is the default one. After that only with ALLOW_SIGNUP;
// everyone else joins by invitation.
describe('Signing up (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  const previous = process.env.ALLOW_SIGNUP;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();
  });

  afterEach(async () => {
    if (previous === undefined) {
      delete process.env.ALLOW_SIGNUP;
    } else {
      process.env.ALLOW_SIGNUP = previous;
    }
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.close();
  });

  const server = () => app.getHttpServer();

  const person = (n: number, organizationName = `Org ${n}`) => ({
    name: `Person ${n}`,
    email: `person${n}@example.com`,
    password: 'password123',
    organizationName,
  });

  const status = async () =>
    (await request(server()).get('/v1/user/sign-up-status').expect(200)).body
      .result;

  it('is open on first run, and makes the account, its default organization and a login', async () => {
    delete process.env.ALLOW_SIGNUP;
    expect(await status()).toEqual({ firstRun: true, canSignUp: true });

    const response = await request(server())
      .post('/v1/user/sign-up')
      .send(person(1, '  Doe Family  '))
      .expect(201);
    const { user, organization } = response.body.result;
    expect(user).toMatchObject({
      name: 'Person 1',
      email: 'person1@example.com',
    });
    expect(user.password).toBeUndefined();
    expect(organization).toMatchObject({
      name: 'Doe Family',
      isDefault: true,
      ownerUserId: user.id,
    });

    // Logged in, as the owner of it, on its Main team
    const cookie = response.headers['set-cookie'][0];
    const mine = await request(server())
      .get('/v1/organization')
      .set('Cookie', cookie)
      .expect(200);
    expect(mine.body.results.map((o) => o.id)).toEqual([organization.id]);
    const [{ count }] = await options.dataSource.query(
      `SELECT count(*)::int AS count FROM team_user tu
       JOIN team t ON t.id = tu.team_id
       WHERE tu.user_id = $1 AND t.organization_id = $2 AND t.is_default`,
      [user.id, organization.id],
    );
    expect(count).toBe(1);

    expect(await status()).toEqual({ firstRun: false, canSignUp: false });
  });

  it('is closed after first run unless ALLOW_SIGNUP is on, and saves nothing', async () => {
    delete process.env.ALLOW_SIGNUP;
    await request(server())
      .post('/v1/user/sign-up')
      .send(person(1))
      .expect(201);

    const refused = await request(server())
      .post('/v1/user/sign-up')
      .send(person(2))
      .expect(403);
    expect(refused.body.code).toBe('SIGN_UP_CLOSED');
    const [{ count }] = await options.dataSource.query(
      'SELECT count(*)::int AS count FROM "user"',
    );
    expect(count).toBe(1);
  });

  it('with ALLOW_SIGNUP, anyone gets an account and an organization of their own', async () => {
    await request(server())
      .post('/v1/user/sign-up')
      .send(person(1))
      .expect(201);
    process.env.ALLOW_SIGNUP = 'true';
    expect(await status()).toEqual({ firstRun: false, canSignUp: true });

    const response = await request(server())
      .post('/v1/user/sign-up')
      .send(person(2))
      .expect(201);
    const { user, organization } = response.body.result;
    expect(organization).toMatchObject({
      name: 'Org 2',
      isDefault: false,
      ownerUserId: user.id,
    });

    // Only theirs: not in the first account's organization
    const memberships = await options.dataSource.query(
      'SELECT organization_id FROM organization_user WHERE user_id = $1',
      [user.id],
    );
    expect(memberships.map((row) => row.organization_id)).toEqual([
      organization.id,
    ]);
  });

  it('refuses an email that already has an account', async () => {
    process.env.ALLOW_SIGNUP = 'true';
    await request(server())
      .post('/v1/user/sign-up')
      .send(person(1))
      .expect(201);
    const response = await request(server())
      .post('/v1/user/sign-up')
      .send({ ...person(1), email: 'PERSON1@example.com' })
      .expect(409);
    expect(response.body.code).toBe('USER_ALREADY_EXISTS');
  });

  it('needs a valid email, a password of 8 or more, and an organization name', async () => {
    const send = (body: Record<string, unknown>) =>
      request(server()).post('/v1/user/sign-up').send(body).expect(400);
    await send({ ...person(1), email: 'not-an-email' });
    await send({ ...person(1), password: 'short' });
    await send({ ...person(1), organizationName: '   ' });
    const { organizationName: _, ...withoutOrganization } = person(1);
    await send(withoutOrganization);

    const [{ count }] = await options.dataSource.query(
      'SELECT count(*)::int AS count FROM "user"',
    );
    expect(count).toBe(0);
  });

  it('lets only one of two first-run sign-ups at once become the first', async () => {
    delete process.env.ALLOW_SIGNUP;
    const results = await Promise.all([
      request(server()).post('/v1/user/sign-up').send(person(1)),
      request(server()).post('/v1/user/sign-up').send(person(2)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 403]);

    const organizations = await options.dataSource.query(
      'SELECT is_default FROM organization',
    );
    expect(organizations).toEqual([{ is_default: true }]);
  });

  it('the old ways in are gone: first-run routes and creating an account for someone', async () => {
    for (const path of ['/v1/user/bootstrap', '/v1/organization/bootstrap']) {
      await request(server()).post(path).send(person(1)).expect(404);
    }
    const first = await request(server())
      .post('/v1/user/sign-up')
      .send(person(1))
      .expect(201);
    await request(server())
      .post('/v1/user')
      .set('Cookie', first.headers['set-cookie'][0])
      .send({ ...person(2), teamId: '7f3c9a52-4b1e-4d2a-9c8e-1a2b3c4d5e6f' })
      .expect(404);
    await request(server())
      .post('/v1/organization-user')
      .set('Cookie', first.headers['set-cookie'][0])
      .send({ userId: first.body.result.user.id })
      .expect(404);
  });
});
