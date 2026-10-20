import {
  EmbeddingElasticsearchService,
  embeddingIndexName,
} from './embedding-elasticsearch.service';

describe('EmbeddingElasticsearchService.deleteIndex', () => {
  function makeService(deleteImpl: jest.Mock) {
    const client: any = { indices: { delete: deleteImpl } };
    const logger: any = { logWithContext: jest.fn() };
    const contextService: any = { getLoggingContext: () => ({}) };
    return new EmbeddingElasticsearchService(client, logger, contextService);
  }

  it("drops the config's index, tolerating one that doesn't exist", async () => {
    const deleteImpl = jest.fn().mockResolvedValue({ acknowledged: true });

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
