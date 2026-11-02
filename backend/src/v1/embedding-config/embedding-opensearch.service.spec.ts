import {
  EmbeddingOpenSearchService,
  embeddingIndexName,
} from './embedding-opensearch.service';

describe('EmbeddingOpenSearchService.deleteIndex', () => {
  function makeService(deleteImpl: jest.Mock) {
    const client: any = { indices: { delete: deleteImpl } };
    const logger: any = { logWithContext: jest.fn() };
    const contextService: any = { getLoggingContext: () => ({}) };
    return new EmbeddingOpenSearchService(client, logger, contextService);
  }

  it("drops the config's index, tolerating one that doesn't exist", async () => {
    const deleteImpl = jest
      .fn()
      .mockResolvedValue({ body: { acknowledged: true } });

    await makeService(deleteImpl).deleteIndex('abc');

    expect(deleteImpl).toHaveBeenCalledWith({
      index: embeddingIndexName('abc'),
      ignore_unavailable: true,
    });
  });

  it('rethrows a failure so the caller can log it', async () => {
    const deleteImpl = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(makeService(deleteImpl).deleteIndex('abc')).rejects.toThrow(
      'boom',
    );
  });
});

describe('EmbeddingOpenSearchService.deleteChunksByContentId', () => {
  function makeService(deleteByQueryImpl: jest.Mock) {
    const client: any = { deleteByQuery: deleteByQueryImpl };
    const logger: any = { logWithContext: jest.fn() };
    const contextService: any = { getLoggingContext: () => ({}) };
    return new EmbeddingOpenSearchService(client, logger, contextService);
  }

  it("deletes every chunk doc for the content id in that config's index, tolerating a missing index", async () => {
    const deleteByQueryImpl = jest
      .fn()
      .mockResolvedValue({ body: { deleted: 3 } });

    await makeService(deleteByQueryImpl).deleteChunksByContentId(
      'ec-1',
      'content-1',
    );

    expect(deleteByQueryImpl).toHaveBeenCalledWith({
      index: embeddingIndexName('ec-1'),
      body: { query: { term: { contentId: 'content-1' } } },
      refresh: false,
      ignore_unavailable: true,
    });
  });

  it('rethrows a failure so the caller can log/handle it', async () => {
    const deleteByQueryImpl = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(
      makeService(deleteByQueryImpl).deleteChunksByContentId(
        'ec-1',
        'content-1',
      ),
    ).rejects.toThrow('boom');
  });
});
