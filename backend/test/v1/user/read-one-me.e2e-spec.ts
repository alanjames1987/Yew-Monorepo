import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { onlyPermissions } from '../../util/as-member';

// The app hides what the caller can't use (Trello 8rgMr2wW), so /me says
// what their teams let them do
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

  it("lists the permissions the caller's teams hold", async () => {
    const { cookie, user } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    await onlyPermissions(options.dataSource, user.id, [
      'searchQuery.readMany',
      'apiKey.readMany',
    ]);

    const response = await request(app.getHttpServer())
      .get('/v1/user/me')
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.result.id).toBe(user.id);
    expect(response.body.permissions).toEqual([
      'apiKey.readMany',
      'searchQuery.readMany',
    ]);
  });
});
