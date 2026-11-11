import {
  ContentChunkOpenSearchService,
  CONTENT_CHUNKS_INDEX,
  contentChunkDocId,
  ContentChunkDocument,
} from './content-chunk-opensearch.service';

describe('ContentChunkOpenSearchService.indexChunks', () => {
  function makeService(bulkImpl: jest.Mock) {
    const client: any = { bulk: bulkImpl };
    const logger: any = { logWithContext: jest.fn() };
    const contextService: any = { getLoggingContext: () => ({}) };
    return new ContentChunkOpenSearchService(client, logger, contextService);
  }

  const doc: ContentChunkDocument = {
    contentId: 'content-1',
    userId: 'u-1',
    userIntegrationId: 'ui-1',
    integrationDomain: 'gmail',
    chunkType: 'prose',
    chunkIndex: 0,
    chunkStart: 0,
    chunkEnd: 100,
    chunkText: 'some chunk text',
  };

  it('is a no-op for an empty document list', async () => {
    const bulkImpl = jest.fn();
    await makeService(bulkImpl).indexChunks([]);
    expect(bulkImpl).not.toHaveBeenCalled();
  });

  it('writes one index action + document pair per chunk, with a deterministic id', async () => {
    const bulkImpl = jest.fn().mockResolvedValue({ body: { errors: false } });

    await makeService(bulkImpl).indexChunks([doc]);

    expect(bulkImpl).toHaveBeenCalledTimes(1);
    const { body } = bulkImpl.mock.calls[0][0];
    expect(body).toHaveLength(2);
    expect(body[0]).toEqual({
      index: {
        _index: CONTENT_CHUNKS_INDEX,
        _id: contentChunkDocId('content-1', 'prose', 0),
      },
    });
    expect(body[1]).toMatchObject(doc);
    expect(typeof body[1].createdAt).toBe('string');
    expect(typeof body[1].updatedAt).toBe('string');
  });
});

describe('ContentChunkOpenSearchService.deleteChunksByContentId', () => {
  function makeService(deleteByQueryImpl: jest.Mock) {
    const client: any = { deleteByQuery: deleteByQueryImpl };
    const logger: any = { logWithContext: jest.fn() };
    const contextService: any = { getLoggingContext: () => ({}) };
    return new ContentChunkOpenSearchService(client, logger, contextService);
  }

  it('deletes every chunk doc for the content id, tolerating a missing index', async () => {
    const deleteByQueryImpl = jest
      .fn()
      .mockResolvedValue({ body: { deleted: 5 } });

    await makeService(deleteByQueryImpl).deleteChunksByContentId('content-1');

    expect(deleteByQueryImpl).toHaveBeenCalledWith({
      index: CONTENT_CHUNKS_INDEX,
      body: { query: { term: { contentId: 'content-1' } } },
      refresh: false,
      ignore_unavailable: true,
    });
  });

  it('rethrows a failure so the caller can log/handle it', async () => {
    const deleteByQueryImpl = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(
      makeService(deleteByQueryImpl).deleteChunksByContentId('content-1'),
    ).rejects.toThrow('boom');
  });
});
