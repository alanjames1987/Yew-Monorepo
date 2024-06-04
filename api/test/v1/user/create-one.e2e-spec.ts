import { INestApplication } from '@nestjs/common';

import { getModelToken } from '@nestjs/mongoose';

import * as request from 'supertest';

import { Model } from 'mongoose';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

// schemas

import { UserEntity } from '../../../src/v1/user/entities/user.entity';

describe('UserController (e2e)', () => {
  let app: INestApplication;

  const MODELS: any = {};

  beforeAll(async () => {
    app = await App.init();

    const userModel = app.get<Model<UserEntity>>(getModelToken(UserEntity.name));

    MODELS.user = userModel;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /v1/user', () => {
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
    };

    beforeAll(async () => {
      // create some users
      await MODELS.user.create(mockData.user);
    });

    afterEach(async () => {
      // clean up
    });

    it('(POST) /v1/user', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/user')
        .send({
          name: 'test',
          email: 'test@test.com',
          password: 'password',
        })
        .expect(201);

      expect(response.body.requestId).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.operation).toBeDefined();
      expect(response.body.result).toBeDefined();

      // body values

      expect(response.body.operation).toEqual('createOne.user');

      // expect(response.body.result.name).toEqual(mockData.user.name);
      // expect(response.body.result.email).toEqual(mockData.user.email);
      // expect(response.body.result.password).toBeUndefined();
    });
  });
});
