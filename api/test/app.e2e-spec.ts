import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

// app module

import { AppModule } from './../src/app.module';

describe('HealthCheckController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('(GET) /healthcheck ', async () => {
    const response = await request(app.getHttpServer())
      .get('/healthcheck')
      .expect(200);
    // .expect('Content-Type', 'text/html; charset=utf-8');

    expect(response.text).toBe('OK');
  });
});
