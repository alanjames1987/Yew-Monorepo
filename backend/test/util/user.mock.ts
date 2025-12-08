import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

export const userMock = {
  user: {
    name: 'test',
    email: 'test@test.com',
    password: 'password',
  },
  user2: {
    name: 'test2',
    email: 'test2@test.com',
    password: 'password',
  },
};

class Values {
  options: {
    app: INestApplication<any>;
    REPOSITORIES: any;
  };
  user: any;
}

export async function createUser(values: Values) {
  const REPOSITORIES = values.options.REPOSITORIES;
  return await REPOSITORIES.user.save(REPOSITORIES.user.create(values.user));
}

export async function createSessionCookie(values: Values) {
  const sess = await request(values.options.app.getHttpServer())
    .post('/v1/user-session')
    .send({
      email: values.user.email,
      password: values.user.password,
    });

  return {
    session: sess.body.result,
    cookie: sess.headers['set-cookie'][0],
  };
}

export async function createUserAndSessionCookie(values: Values) {
  const user = await createUser(values);
  const { session, cookie } = await createSessionCookie(values);

  return {
    user: user,
    session: session,
    cookie: cookie,
  };
}
