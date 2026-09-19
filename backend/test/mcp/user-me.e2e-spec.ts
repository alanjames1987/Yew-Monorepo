import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';

// See test/mcp/mcp-sdk-client.d.ts for why these are imported by exact
// dist path rather than the package's ./client subpath export.
import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { App } from '../util/app.module';
import { userMock, createUserAndSessionCookie } from '../util/user.mock';
import { MCP_SERVER_ENABLED } from '../../src/common/config/secrets';

// See test/mcp/health.e2e-spec.ts for why this is gated the same way.
const describeMcp = MCP_SERVER_ENABLED ? describe : describe.skip;

describeMcp('MCP user.me tool (e2e)', () => {
  let options: any;
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();

    await app.listen(0);
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  it('returns the authenticated user without any input', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const client = new Client({ name: 'mcp-user-me-e2e', version: '0.0.1' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      { requestInit: { headers: { Cookie: cookie } } },
    );

    await client.connect(transport);

    try {
      const result = await client.callTool({ name: 'user.me', arguments: {} });
      const item = result.structuredContent as any;

      expect(item.userId).toBe(user.id.toString());
      expect(item.name).toBe(userMock.user.name);
      expect(item.email).toBe(userMock.user.email);
      expect((result.content as any)[0].text).toBe(
        `You are talking to ${userMock.user.name}.`,
      );
    } finally {
      await transport.close();
    }
  });
});
