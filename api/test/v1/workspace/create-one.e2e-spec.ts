import { INestApplication } from '@nestjs/common';

import * as request from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './../../util/app.module';

describe('WorkspaceController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await App.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /v1/workspace', () => {
    // const mockData = {
    //   workspace: {
    //     _id: uuidv7(),
    //     name: 'test',
    //     email: 'test@test.com',
    //     password: 'password',
    //   },
    // };

    beforeEach(async () => {
      // clean up
      // create some workspaces
    });

    afterEach(async () => {
      // clean up
    });

    it('(POST) /v1/workspace', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/workspace')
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

      expect(response.body.operation).toEqual('createOne.workspace');

      // expect(response.body.result.userId).toEqual(mockData.user._id);
      // expect(response.body.result.name).toEqual(...);
    });
  });
});
