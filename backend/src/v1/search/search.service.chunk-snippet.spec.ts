import { SearchService } from './search.service';

// searchOpenSearchChunks must export the matching chunk's highlight as the
// result's snippet. Before this, a document found only by the chunk engine
// came back with snippet: '' and the agent (which only sees snippets) had no
// evidence the match was real - e.g. "I am vengeance. I am the night." whose
// OCR'd transcript reads "l am vengeance. lam the night." only matched here.
function buildService(hits: any[], entities: any[]) {
  const openSearchClient = {
    search: jest.fn().mockResolvedValue({
      body: { hits: { total: { value: hits.length }, hits } },
    }),
  };
  const contentRepository = { find: jest.fn().mockResolvedValue(entities) };
  const logger = { logWithContext: jest.fn(), errorWithContext: jest.fn() };
  const contextService = { getLoggingContext: jest.fn().mockReturnValue({}) };
  const organizationUserService = {
    readOrganizationIdForUser: jest.fn().mockResolvedValue('org-1'),
  };
  const userIntegrationService = {
    readIdsByOrganizationId: jest.fn().mockResolvedValue(['ui-1']),
  };
  const service = new SearchService(
    contentRepository as any,
    openSearchClient as any,
    undefined as any,
    undefined as any,
    undefined as any,
    logger as any,
    contextService as any,
    organizationUserService as any,
    userIntegrationService as any,
  );
  return { service, openSearchClient };
}

function entity(id: string) {
  return {
    id,
    userId: 'user-1',
    userIntegrationId: 'ui-1',
    integrationDomain: 'jellyfin',
    integrationVersion: '1.0.0',
    content: { title: id },
    contentSize: 10,
    externalId: id,
    externalTimestamp: null,
    searchableText: 'full transcript',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('searchOpenSearchChunks snippet', () => {
  it('requests a chunkText highlight', async () => {
    const { service, openSearchClient } = buildService([], []);
    await (service as any).searchOpenSearchChunks('user-1', { q: 'x' });
    const body = openSearchClient.search.mock.calls[0][0].body;
    expect(body.highlight.fields).toEqual({ chunkText: {} });
    expect(body.highlight.number_of_fragments).toBe(1);
  });

  it('uses the matching chunk highlight as the snippet', async () => {
    const { service } = buildService(
      [
        {
          _score: 5,
          _source: { contentId: 'c1' },
          highlight: {
            chunkText: ['l am <em>vengeance</em>. lam the <em>night</em>.'],
          },
        },
        { _score: 3, _source: { contentId: 'c2' } },
      ],
      [entity('c2'), entity('c1')],
    );
    const result = await (service as any).searchOpenSearchChunks('user-1', {
      q: 'I am vengeance. I am the night.',
    });
    expect(result.results.map((r: any) => [r.id, r.snippet])).toEqual([
      ['c1', 'l am <em>vengeance</em>. lam the <em>night</em>.'],
      ['c2', ''],
    ]);
  });
});
