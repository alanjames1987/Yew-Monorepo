import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from './util/app.module';

describe('HealthController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
  });

  afterAll(async () => {
    await App.close();
  });

  it('(GET) /health/live', async () => {
    const response = await request(app.getHttpServer())
      .get('/health/live')
      .expect(200);

    expect(response.body.status).toBe('ok');
    expect(response.body.timestamp).toBeDefined();
  });

  it('(GET) /health/ready', async () => {
    const response = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);

    expect(['ok', 'degraded']).toContain(response.body.status);
    expect(Array.isArray(response.body.checks)).toBe(true);

    const componentNames = response.body.checks.map((c: any) => c.component);
    expect(componentNames).toEqual(
      expect.arrayContaining(['database', 'cache', 'filesystem']),
    );
  });

  it('(GET) /health', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(['healthy', 'unhealthy']).toContain(response.body.status);
    expect(response.body.uptime).toBeGreaterThanOrEqual(0);
    expect(response.body.memory).toBeDefined();
    expect(Array.isArray(response.body.components)).toBe(true);
  });
});
