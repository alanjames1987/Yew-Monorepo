import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';

// Imported via the literal dist path, not the package's ./client subpath
// export - this repo's tsconfig uses classic "moduleResolution": "node",
// which resolves relative to disk, not through package.json's `exports`
// map, and `./client`'s exports entry doesn't re-export
// StreamableHTTPClientTransport anyway (only `Client`).
import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { App } from '../util/app.module';
import { userMock, createUserAndSessionCookie } from '../util/user.mock';
import { MCP_SERVER_ENABLED } from '../../src/common/config/secrets';

// The /mcp route only exists when MCP_SERVER_ENABLED is true (see
// .github/workflows/push->*->api-lint-e2e.yaml, which sets it for the e2e
// job). Skip rather than fail when running locally without the flag set,
// since there's no route to hit at all in that case.
const describeMcp = MCP_SERVER_ENABLED ? describe : describe.skip;

describeMcp('MCP health-check tool (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();

    // The MCP client transport speaks real HTTP (fetch + SSE), so it
    // needs an actual bound port - supertest's in-memory injection isn't
    // enough here, unlike the rest of this app's e2e tests.
    await app.listen(0);
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  async function connectClient(headers?: Record<string, string>) {
    const client = new Client({ name: 'mcp-health-e2e', version: '0.0.1' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      headers ? { requestInit: { headers } } : undefined,
    );

    await client.connect(transport);

    return { client, transport };
  }

  it('rejects a connection with no session cookie', async () => {
    await expect(connectClient()).rejects.toBeDefined();
  });

  it('runs health-check as the authenticated user', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const result = await client.callTool({
        name: 'health-check',
        arguments: {},
      });

      const payload = JSON.parse((result.content as any)[0].text);

      expect(payload.status).toBe('ok');
      expect(payload.userId).toBe(user.id.toString());
      expect(payload.userEmail).toBe(user.email);
    } finally {
      await transport.close();
    }
  });
});
