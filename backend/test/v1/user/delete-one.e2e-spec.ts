import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from '../../util/app.module';

describe.skip('UserController (e2e)', () => {
  let app: INestApplication;
  let REPOSITORIES: any = {};

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
    REPOSITORIES = options.REPOSITORIES;

    // clean up from any previous tests
    await App.clearDatabase();
  });

  afterAll(async () => {
    // clean up
    // this must be done before the app is closed
    await App.clearDatabase();

    // close the app to close the database connection
    // this will allow the tests to finish
    await App.close();
  });

  describe('DELETE /v1/user/:id', () => {
    // TODO: move this to a central place
    const mockData = {
      user: {
        name: 'test',
        email: 'test@test.com',
        password: 'password',
      },
    };

    afterEach(async () => {
      // clean up between tests
      await App.clearDatabase();
    });

    it('(success) valid values', async () => {
      // create a user
      const userEntity = REPOSITORIES.user.create(mockData.user);
      const user = await REPOSITORIES.user.save(userEntity);

      const response = await request(app.getHttpServer())
        .delete(`/v1/user/${user.id}`)
        .expect(204);

      expect(response.body).toBeDefined();

      // supertest interprets an empty body as an empty object
      expect(response.body).toStrictEqual({});

      // check that the record was soft deleted
      // TypeORM soft delete sets deletedAt timestamp
      const recordAfterDelete = await REPOSITORIES.user.findOne({
        where: { id: user.id },
        withDeleted: true,
      });

      expect(recordAfterDelete.name).toBe(mockData.user.name);
      expect(recordAfterDelete.email).toBe(mockData.user.email);

      // this should be defined because it came from the database
      expect(recordAfterDelete.password).toBeDefined();

      expect(recordAfterDelete.createdAt).toBeDefined();
      expect(recordAfterDelete.updatedAt).toBeDefined();

      expect(recordAfterDelete.deletedAt).toBeDefined();
    });
  });
});
