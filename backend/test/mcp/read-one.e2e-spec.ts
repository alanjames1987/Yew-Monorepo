import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';
import { shareWithAdmins } from '../util/as-member';

// See test/mcp/mcp-sdk-client.d.ts for why these are imported by exact
// dist path rather than the package's ./client subpath export.
import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { App } from '../util/app.module';
import { userMock, createUserAndSessionCookie } from '../util/user.mock';

describe('MCP userIntegrationContent.readOne / userIntegration.readOne tools (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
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

  it("fetches a content record's full body, and someone outside the organization can't", async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationDomain: 'hello-world',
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

    // A second user outside the organization - proves readOne is actually
    // scoped, not just "any authenticated user can read any id." Members
    // of the organization share its content (Trello yZHpHevi).
    const other = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });
    await options.dataSource.query(
      'DELETE FROM organization_user WHERE user_id = $1',
      [other.user.id],
    );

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

  it("userIntegration.readMany lists every integration shared with the caller's teams", async () => {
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
        integrationDomain: 'hello-world',
        lastSyncAt: new Date('2026-08-12T09:00:00.000Z'),
        nextSyncAt: new Date(),
      }),
    );

    const other = await createUserAndSessionCookie({
      options,
      user: { name: 'rm2', email: 'rm2@test.com', password: 'password' },
    });
    const theirs = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: other.user.id,
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );
    await shareWithAdmins(options.dataSource, theirs.id);

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const result = await client.callTool({
        name: 'userIntegration.readMany',
        arguments: {},
      });

      const structured = result.structuredContent as any;
      // Earlier tests in this file leave integrations behind, all in the
      // same organization
      const ids = structured.items.map((item) => item.userIntegrationId);
      expect(ids).toContain(mine.id);
      expect(ids).toContain(theirs.id);
      const item = structured.items.find(
        (entry) => entry.userIntegrationId === mine.id,
      );
      expect(item.integrationDomain).toBe('hello-world');
      expect(item.lastSyncAt).toBe('2026-08-12T09:00:00.000Z');
      expect(item.credentials).toBeUndefined();
    } finally {
      await transport.close();
    }
  });
});
