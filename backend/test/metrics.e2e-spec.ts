import { INestApplication } from '@nestjs/common';
import { default as request } from 'supertest';

import { App } from './util/app.module';

describe('MetricsController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const options = await App.init();
    app = options.app;
  });

  afterAll(async () => {
    await App.close();
  });

  it('(GET) /metrics returns valid Prometheus exposition text, not JSON', async () => {
    const response = await request(app.getHttpServer())
      .get('/metrics')
      .expect(200);

    expect(response.headers['content-type']).toMatch(/text\/plain/);

    // The global ResponseInterceptor spreads every handler's return value
    // into a response envelope ({...data, requestId, ...}). Spreading a
    // string explodes it into a char-indexed object ({"0":"#","1":" ",...}),
    // which still reports a text/plain content-type but is not valid
    // Prometheus exposition format. Guard against that regression directly.
    expect(response.text.startsWith('{"0":')).toBe(false);

    const lines = response.text.split('\n').filter((line) => line.length > 0);

    expect(lines.some((line) => line.startsWith('# HELP'))).toBe(true);
    expect(lines.some((line) => line.startsWith('# TYPE'))).toBe(true);

    // Every non-comment line must be a valid Prometheus sample:
    // metric_name{optional="labels"} value, where value is a float or one
    // of the spec's special values (NaN/+Inf/-Inf - e.g. eventloop lag
    // stddev reports NaN until enough samples exist).
    const sampleLinePattern =
      /^[a-zA-Z_:][a-zA-Z0-9_:]*(\{[^}]*\})?\s+(nan|[+-]?inf|-?[0-9.eE+-]+)(\s+[0-9]+)?$/i;
    const sampleLines = lines.filter((line) => !line.startsWith('#'));

    expect(sampleLines.length).toBeGreaterThan(0);
    sampleLines.forEach((line) => {
      expect(line).toMatch(sampleLinePattern);
    });
  });
});
