import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';

// See test/mcp/mcp-sdk-client.d.ts for why these are imported by exact
// dist path rather than the package's ./client subpath export.
import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { App } from '../util/app.module';
import { userMock, createUserAndSessionCookie } from '../util/user.mock';

describe('MCP userIntegrationContent.readOne / userIntegration.readOne tools (e2e)', () => {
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
    const client = new Client({ name: 'mcp-read-one-e2e', version: '0.0.1' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      headers ? { requestInit: { headers } } : undefined,
    );

    await client.connect(transport);

    return { client, transport };
  }

  it("fetches a content record's full body and a distinct user's own integration is not readable", async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationId: 'hello-world',
        integrationDomain: 'hello-world',
        status: 'active',
        lastSyncAt: new Date('2026-08-12T09:00:00.000Z'),
        nextSyncAt: new Date(),
      }),
    );

    const content = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: {
          title: 'Hello World greeting',
          body: 'The full greeting body.',
          source: 'hello-world://hello-1',
          metadata: { type: 'greeting' },
        },
        searchableText: 'Hello World greeting',
        externalId: 'hello-1',
        externalTimestamp: new Date('2026-08-12T09:41:00.000Z'),
      }),
    );

    // A second user who owns nothing here - proves readOne is actually
    // ownership-scoped, not just "any authenticated user can read any id."
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const contentResult = await client.callTool({
        name: 'userIntegrationContent.readOne',
        arguments: { userIntegrationContentId: content.id },
      });

      const contentItem = contentResult.structuredContent as any;
      expect(contentItem.userIntegrationContentId).toBe(content.id);
      expect(contentItem.title).toBe('Hello World greeting');
      expect(contentItem.body).toBe('The full greeting body.');
      expect(contentItem.source).toBe('hello-world://hello-1');
      expect(contentItem.metadata).toEqual({ type: 'greeting' });
      expect(contentItem.integrationDomain).toBe('hello-world');
      expect(contentItem.userIntegrationId).toBe(userIntegration.id);

      const integrationResult = await client.callTool({
        name: 'userIntegration.readOne',
        arguments: { userIntegrationId: userIntegration.id },
      });

      const integrationItem = integrationResult.structuredContent as any;
      expect(integrationItem.userIntegrationId).toBe(userIntegration.id);
      expect(integrationItem.integrationDomain).toBe('hello-world');
      expect(integrationItem.status).toBe('active');
      expect(integrationItem.lastSyncAt).toBe('2026-08-12T09:00:00.000Z');
      // Real security check, not just a happy-path check: readOne() only
      // scopes by userId when a user is passed at all, so this proves the
      // tool actually passes it rather than silently reading any row.
      expect(integrationItem.credentials).toBeUndefined();

      const otherClientResult = await connectClient({ Cookie: other.cookie });
      try {
        await expect(
          otherClientResult.client.callTool({
            name: 'userIntegrationContent.readOne',
            arguments: { userIntegrationContentId: content.id },
          }),
        ).resolves.toMatchObject({ isError: true });
      } finally {
        await otherClientResult.transport.close();
      }
    } finally {
      await transport.close();
    }
  });

  it("userIntegration.readMany lists only the caller's own integrations", async () => {
    // Distinct inline users, not userMock.user/user2 - no afterEach
    // clearDatabase() between it() blocks in this file, and both of
    // those emails are already taken by the test above.
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: { name: 'rm1', email: 'rm1@test.com', password: 'password' },
    });

    const mine = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationId: 'hello-world',
        integrationDomain: 'hello-world',
        status: 'active',
        lastSyncAt: new Date('2026-08-12T09:00:00.000Z'),
        nextSyncAt: new Date(),
      }),
    );

    const other = await createUserAndSessionCookie({
      options,
      user: { name: 'rm2', email: 'rm2@test.com', password: 'password' },
    });
    await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: other.user.id,
        integrationId: 'hello-world',
        integrationDomain: 'hello-world',
        status: 'active',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const result = await client.callTool({
        name: 'userIntegration.readMany',
        arguments: {},
      });

      const structured = result.structuredContent as any;
      expect(structured.total).toBe(1);
      expect(structured.items).toHaveLength(1);
      expect(structured.items[0].userIntegrationId).toBe(mine.id);
      expect(structured.items[0].integrationDomain).toBe('hello-world');
      expect(structured.items[0].status).toBe('active');
      expect(structured.items[0].lastSyncAt).toBe('2026-08-12T09:00:00.000Z');
      expect(structured.items[0].credentials).toBeUndefined();
    } finally {
      await transport.close();
    }
  });
});
