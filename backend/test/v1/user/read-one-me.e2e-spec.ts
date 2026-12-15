import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { onlyPermissions } from '../../util/as-member';
import { MEMBER_PERMISSIONS } from '../../../src/v1/permission/permission.list';

// The app hides what the caller can't use (Trello 8rgMr2wW), so /me says
// what they can do: the baseline plus their grants (Trello pdbQfza6)
describe('GET /v1/user/me permissions (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;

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

  it('lists the baseline plus the grants the caller holds', async () => {
    // The first account owns the organization, so the caller is the second
    await createUserAndSessionCookie({ options, user: userMock.user2 });
    const { cookie, user } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    await onlyPermissions(options.dataSource, user.id, ['apiKey.readMany']);

    const response = await request(app.getHttpServer())
      .get('/v1/user/me')
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.result.id).toBe(user.id);
    const permissions: string[] = response.body.permissions;
    expect(permissions).toEqual([...permissions].sort());
    expect(permissions).toEqual(
      expect.arrayContaining([...MEMBER_PERMISSIONS, 'apiKey.readMany']),
    );
    expect(permissions).toHaveLength(MEMBER_PERMISSIONS.length + 1);
    expect(permissions).not.toContain('apiKey.createOne');
    expect(permissions).not.toContain('*');
  });

  it('lists * for the owner', async () => {
    const { cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    const response = await request(app.getHttpServer())
      .get('/v1/user/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body.permissions).toContain('*');
  });
});
