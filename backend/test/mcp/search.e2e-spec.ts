import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';
import { default as request } from 'supertest';

// See test/mcp/mcp-sdk-client.d.ts for why these are imported by exact
// dist path rather than the package's ./client subpath export.
import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { App } from '../util/app.module';
import { userMock, createUserAndSessionCookie } from '../util/user.mock';
import { indexContentForSearch } from '../util/index-content-for-search';

describe('MCP search tool (e2e)', () => {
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
    const client = new Client({ name: 'mcp-search-e2e', version: '0.0.1' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      headers ? { requestInit: { headers } } : undefined,
    );

    await client.connect(transport);

    return { client, transport };
  }

  it('returns a minimal item shape via structuredContent', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );

    const searchableText =
      'Project kickoff notes. Hello world was the phrase the team used ' +
      'as a placeholder title before the real project name was chosen ' +
      'during the planning meeting on Friday.';

    const content = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: {
          title: 'Hello World greeting',
          body: searchableText,
          source: 'hello-world://hello-1',
          metadata: {},
        },
        searchableText,
        externalId: 'hello-1',
        externalTimestamp: new Date('2026-08-12T09:41:00.000Z'),
      }),
    );
    await indexContentForSearch(app, content);

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const tools = await client.listTools();
      const searchTool = tools.tools.find((tool) => tool.name === 'search');

      expect(searchTool?.inputSchema.properties?.q?.description).toEqual(
        expect.stringContaining('search query'),
      );
      // Regression check for the Date-typed-schema bug: listTools() itself
      // used to throw "Date cannot be represented in JSON Schema" before
      // even reaching this point, because updatedAtFrom/updatedAtTo were
      // z.coerce.date() - a type with no JSON Schema representation under
      // @rekog/mcp-nest's zod conversion. Getting this far at all proves
      // the fix; this also pins the resulting schema shape.
      expect(
        (searchTool?.inputSchema.properties?.updatedAtFrom as any)?.type,
      ).toBe('string');
      expect(
        (searchTool?.inputSchema.properties?.updatedAtFrom as any)?.format,
      ).toBe('date-time');

      const result = await client.callTool({
        name: 'search',
        arguments: { q: 'Hello' },
      });

      const structured = result.structuredContent as any;

      expect(structured.total).toBe(1);
      expect(structured.skip).toBe(0);
      expect(structured.limit).toBe(10);
      expect(structured.items).toHaveLength(1);

      // content[] must carry the same data as structuredContent - it's
      // the only channel every MCP client is guaranteed to feed back to
      // the model, and some clients never surface structuredContent at all.
      const text = (result.content as any)[0].text;
      expect(text).toContain('Returned 1 of 1 result(s).');
      expect(JSON.parse(text.split('\n\n')[1])).toEqual(structured);

      const item = structured.items[0];
      expect(item.userIntegrationContentId).toBe(content.id);
      expect(item.id).toBeUndefined();
      expect(item.title).toBe('Hello World greeting');
      expect(item.source).toBe('hello-world://hello-1');
      expect(item.integrationDomain).toBe('hello-world');
      expect(item.userIntegrationId).toBe(userIntegration.id);
      expect(item.externalTimestamp).toBe('2026-08-12T09:41:00.000Z');
      // OpenSearch's highlight feature wraps the matched term in
      // <em>...</em> by default - see test/v1/search/read-many.e2e-spec.ts
      // for the same check against the REST path.
      expect(item.snippet).toContain('<em>Hello</em>');
      expect(item.content).toBeUndefined();
      expect(item.searchableText).toBeUndefined();
    } finally {
      await transport.close();
    }
  });

  it('pages through results with explicit skip/limit', async () => {
    // A different mock user than the first test - there's no afterEach
    // clearDatabase() between it() blocks in this file, and both tests
    // create a user via email, which is unique.
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: userMock.user2,
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );

    for (let i = 0; i < 3; i++) {
      const saved = await options.REPOSITORIES.userIntegrationContent.save(
        options.REPOSITORIES.userIntegrationContent.create({
          userId: user.id,
          userIntegrationId: userIntegration.id,
          integrationDomain: 'hello-world',
          content: {
            title: `Pagination item ${i}`,
            body: `Pagination test document number ${i}`,
            source: `hello-world://pagination-${i}`,
            metadata: {},
          },
          searchableText: `Pagination test document number ${i}`,
          externalId: `pagination-${i}`,
          externalTimestamp: new Date(),
        }),
      );
      await indexContentForSearch(app, saved);
    }

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const result = await client.callTool({
        name: 'search',
        arguments: { q: 'Pagination', skip: 1, limit: 1 },
      });

      const structured = result.structuredContent as any;

      expect(structured.total).toBe(3);
      expect(structured.skip).toBe(1);
      expect(structured.limit).toBe(1);
      expect(structured.items).toHaveLength(1);
    } finally {
      await transport.close();
    }
  });

  it('rejects a search call with no session cookie', async () => {
    await expect(connectClient()).rejects.toBeDefined();
  });

  it('sorts by externalTimestamp ascending via sortKey/sortValue', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: { name: 'test3', email: 'test3@test.com', password: 'password' },
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );

    const older = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: {
          title: 'Sortable older',
          body: 'sortable content older',
          source: 'hello-world://sortable-older',
          metadata: {},
        },
        searchableText: 'sortable content older',
        externalId: 'sortable-older',
        externalTimestamp: new Date('2026-01-01'),
      }),
    );

    const newer = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: {
          title: 'Sortable newer',
          body: 'sortable content newer',
          source: 'hello-world://sortable-newer',
          metadata: {},
        },
        searchableText: 'sortable content newer',
        externalId: 'sortable-newer',
        externalTimestamp: new Date('2026-06-01'),
      }),
    );
    await indexContentForSearch(app, older);
    await indexContentForSearch(app, newer);

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const result = await client.callTool({
        name: 'search',
        arguments: {
          q: 'sortable',
          sortKey: 'externalTimestamp',
          sortValue: 'asc',
        },
      });

      const structured = result.structuredContent as any;
      expect(
        structured.items.map((i: any) => i.userIntegrationContentId),
      ).toEqual([older.id, newer.id]);
    } finally {
      await transport.close();
    }
  });

  it('filters by updatedAtFrom/updatedAtTo passed as ISO strings', async () => {
    const { user, cookie } = await createUserAndSessionCookie({
      options,
      user: { name: 'test4', email: 'test4@test.com', password: 'password' },
    });

    const userIntegration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId: user.id,
        integrationDomain: 'hello-world',
        lastSyncAt: new Date(),
        nextSyncAt: new Date(),
      }),
    );

    const inRange = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: {},
        searchableText: 'datefilter content in range',
        externalId: 'datefilter-in-range',
        externalTimestamp: new Date(),
      }),
    );
    const inRangeUpdatedAt = new Date('2026-06-15');
    await options.dataSource.query(
      'UPDATE user_integration_content SET updated_at = $1 WHERE id = $2',
      [inRangeUpdatedAt, inRange.id],
    );
    // Index with the overridden updatedAt, not the original save-time
    // value - the OpenSearch range filter below queries the document's
    // own indexed updatedAt field (see searchOpenSearch()), so the index
    // must reflect the same value the raw SQL UPDATE just gave Postgres.
    await indexContentForSearch(app, {
      ...inRange,
      updatedAt: inRangeUpdatedAt,
    });

    const outOfRange = await options.REPOSITORIES.userIntegrationContent.save(
      options.REPOSITORIES.userIntegrationContent.create({
        userId: user.id,
        userIntegrationId: userIntegration.id,
        integrationDomain: 'hello-world',
        content: {},
        searchableText: 'datefilter content out of range',
        externalId: 'datefilter-out-of-range',
        externalTimestamp: new Date(),
      }),
    );
    const outOfRangeUpdatedAt = new Date('2026-01-01');
    await options.dataSource.query(
      'UPDATE user_integration_content SET updated_at = $1 WHERE id = $2',
      [outOfRangeUpdatedAt, outOfRange.id],
    );
    await indexContentForSearch(app, {
      ...outOfRange,
      updatedAt: outOfRangeUpdatedAt,
    });

    const { client, transport } = await connectClient({ Cookie: cookie });

    try {
      const result = await client.callTool({
        name: 'search',
        arguments: {
          q: 'datefilter',
          updatedAtFrom: '2026-06-01T00:00:00Z',
          updatedAtTo: '2026-06-30T00:00:00Z',
        },
      });

      const structured = result.structuredContent as any;
      expect(
        structured.items.map((i: any) => i.userIntegrationContentId),
      ).toEqual([inRange.id]);
    } finally {
      await transport.close();
    }
  });

  // qpjOXRxe: the agent sends the user search it is answering as the
  // x-canknowpy-parent-search-query-id header; the MCP search row records it only
  // when that search belongs to the same user.
  describe('parent search link', () => {
    async function mcpRowsFor(userId: string) {
      return options.dataSource.query(
        `SELECT parent_search_query_id FROM search_query
         WHERE user_id = $1 AND source = 'mcp'`,
        [userId],
      );
    }

    async function callSearch(headers: Record<string, string>) {
      const { client, transport } = await connectClient(headers);
      try {
        await client.callTool({ name: 'search', arguments: { q: 'snail' } });
      } finally {
        await transport.close();
      }
    }

    async function createUserSearch(cookie: string): Promise<string> {
      const response = await request(app.getHttpServer())
        .post('/v1/search-query')
        .set('Cookie', cookie)
        .send({ q: 'have you seen this snail' })
        .expect(201);
      return response.body.result.id;
    }

    it('records the parent when it is your own search', async () => {
      const { user, cookie } = await createUserAndSessionCookie({
        options,
        user: { ...userMock.user, email: 'parent-own@example.com' },
      });
      const parentId = await createUserSearch(cookie);

      await callSearch({
        Cookie: cookie,
        'x-canknowpy-parent-search-query-id': parentId,
      });

      expect(await mcpRowsFor(user.id)).toEqual([
        { parent_search_query_id: parentId },
      ]);
    });

    it("ignores another user's search", async () => {
      const other = await createUserAndSessionCookie({
        options,
        user: { ...userMock.user2, email: 'parent-other@example.com' },
      });
      const otherSearchId = await createUserSearch(other.cookie);
      const { user, cookie } = await createUserAndSessionCookie({
        options,
        user: { ...userMock.user, email: 'parent-victim@example.com' },
      });

      await callSearch({
        Cookie: cookie,
        'x-canknowpy-parent-search-query-id': otherSearchId,
      });

      expect(await mcpRowsFor(user.id)).toEqual([
        { parent_search_query_id: null },
      ]);
    });

    it('ignores a malformed or missing header', async () => {
      const { user, cookie } = await createUserAndSessionCookie({
        options,
        user: { ...userMock.user, email: 'parent-none@example.com' },
      });

      await callSearch({
        Cookie: cookie,
        'x-canknowpy-parent-search-query-id': 'not-a-uuid',
      });
      await callSearch({ Cookie: cookie });

      expect(await mcpRowsFor(user.id)).toEqual([
        { parent_search_query_id: null },
        { parent_search_query_id: null },
      ]);
    });
  });
});
