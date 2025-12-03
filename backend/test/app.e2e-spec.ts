import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

// app module

// this is a App class made just for testing
// it should mimic the real app module
import { App } from './util/app.module';

// TODO: determine why this test fails in GitHub / GitLab CI/CD
// until then this will remain skipped
describe.skip('HealthCheckController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
  });

  afterAll(async () => {
    await App.close();
  });

  it('(GET) /healthcheck ', async () => {
    const response = await request(app.getHttpServer())
      .get('/healthcheck')
      .expect(200);

    expect(response.text).toBe('OK');
  });
});
