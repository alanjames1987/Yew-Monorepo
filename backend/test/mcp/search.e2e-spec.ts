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

describeMcp('MCP search tool (e2e)', () => {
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

  async function connectClient(headers?: Record<string, string>) {
    const client = new Client({ name: 'mcp-search-e2e', version: '0.0.1' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      headers ? { requestInit: { headers } } : undefined,
    );

    await client.connect(transport);

    return { client, transport };
  }

  it('returns matching results in the same shape as the REST search response', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationId: 'hello-world',
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );

    const searchableText =
      'Project kickoff notes. Hello world was the phrase the team used ' +
      'as a placeholder title before the real project name was chosen ' +
      'during the planning meeting on Friday.';

    await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: { message: 'Hello world' },
        searchableText,
        externalId: 'hello-1',
        externalTimestamp: new Date(),
      }),
    );

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const tools = await client.listTools();
      const searchTool = tools.tools.find((tool) => tool.name === 'search');

      expect(searchTool?.inputSchema.properties?.q?.description).toEqual(
        expect.stringContaining('search query'),
      );

      const result = await client.callTool({
        name: 'search',
        arguments: { q: 'Hello' },
      });

      const payload = JSON.parse((result.content as any)[0].text);

      expect(payload.operation).toBe('search.readMany');
      expect(payload.requestId).toBeDefined();
      expect(payload.timestamp).toBeDefined();
      expect(typeof payload.duration).toBe('number');
      expect(payload.query.q).toBe('Hello');
      expect(payload.pagination.total).toBe(1);
      expect(payload.results[0].searchableText).toBe(searchableText);
      // See test/v1/search/read-many.e2e-spec.ts for why this checks the
      // <b>...</b> markup rather than snippet length.
      expect(payload.results[0].snippet).toContain('<b>Hello</b>');
      expect(payload.results[0].content.summary).toBeUndefined();
    } finally {
      await transport.close();
    }
  });

  it('rejects a search call with no session cookie', async () => {
    await expect(connectClient()).rejects.toBeDefined();
  });
});
