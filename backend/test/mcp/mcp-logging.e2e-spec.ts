import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';

// See test/mcp/mcp-sdk-client.d.ts for why these are imported by exact
// dist path rather than the package's ./client subpath export.
import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { default as request } from 'supertest';

import { App } from '../util/app.module';
import { userMock, createUserAndSessionCookie } from '../util/user.mock';

import { CustomLoggerService } from '../../src/common/logger/logger.service';
import { mcpLogs } from '../../src/mcp/mcp.log';

describe('MCP usage audit logging (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let baseUrl: string;
  let logger: CustomLoggerService;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();

    await app.listen(0);
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    logger = app.get(CustomLoggerService);
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  it('tags the requestId as MCP-sourced and logs the tool name/arguments for an authenticated tool call', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const logSpy = jest.spyOn(logger, 'logWithContext');

    const client = new Client({ name: 'mcp-logging-e2e', version: '0.0.1' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      { requestInit: { headers: { Cookie: cookie } } },
    );
    await client.connect(transport);

    try {
      await client.callTool({ name: 'user.me', arguments: {} });

      expect(logSpy).toHaveBeenCalledWith(
        expect.objectContaining({ code: mcpLogs.requestAuthenticated.code }),
        expect.objectContaining({
          requestId: expect.stringMatching(/^mcp-/),
          userId: user.id.toString(),
          toolName: 'user.me',
        }),
      );
    } finally {
      await transport.close();
      logSpy.mockRestore();
    }
  });

  it('rejects an MCP request with no credentials and logs the rejection', async () => {
    const warnSpy = jest.spyOn(logger, 'warnWithContext');

    await request(app.getHttpServer())
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({ jsonrpc: '2.0', id: 1, method: 'ping' })
      .expect(401);

    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({ code: mcpLogs.requestRejected.code }),
      expect.objectContaining({
        requestId: expect.stringMatching(/^mcp-/),
      }),
    );
    expect(
      warnSpy.mock.calls.some(([message]) =>
        (message as any).message?.includes('missing_credentials'),
      ),
    ).toBe(true);

    warnSpy.mockRestore();
  });

  it('rejects an MCP request with an invalid bearer token and logs the rejection', async () => {
    const warnSpy = jest.spyOn(logger, 'warnWithContext');

    await request(app.getHttpServer())
      .post('/mcp')
      .set('Authorization', 'Bearer not-a-real-token')
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({ jsonrpc: '2.0', id: 1, method: 'ping' })
      .expect(401);

    expect(
      warnSpy.mock.calls.some(([message]) =>
        (message as any).message?.includes('invalid_token'),
      ),
    ).toBe(true);

    warnSpy.mockRestore();
  });
});
