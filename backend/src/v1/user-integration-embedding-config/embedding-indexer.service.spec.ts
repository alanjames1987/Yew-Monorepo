/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * Tests `EmbeddingIndexerService.indexOne`/`deleteOne` against a plain
 * (non-NestJS-TestingModule) instantiation with mocked collaborators,
 * matching the style already used in embedding-opensearch.service.spec.ts.
 * `buildEmbeddings` and `chunkText` are jest.mock'd at the module level so
 * no real provider/chunking logic runs.
 *
 * The case that matters most here: `embedContentForConfig` must delete a
 * content row's existing chunks *before* writing new ones on every call,
 * not just on an explicit delete - otherwise re-chunking into fewer chunks
 * than before leaves the old higher-index chunks stale in the vector index
 * forever (see embedding-opensearch.service.ts's deleteChunksByContentId
 * doc comment).
 */

import { EmbeddingIndexerService } from './embedding-indexer.service';

jest.mock('../embedding-config/providers/build-embeddings', () => ({
  buildEmbeddings: jest.fn(),
}));
jest.mock('../embedding-config/chunk', () => ({
  chunkText: jest.fn(),
}));

import { buildEmbeddings } from '../embedding-config/providers/build-embeddings';
import { chunkText } from '../embedding-config/chunk';

describe('EmbeddingIndexerService', () => {
  // Must clear MIN_EMBEDDABLE_BODY_LENGTH (120 chars, see
  // embedding-indexer.service.ts) so embedContentForConfig actually
  // reaches indexChunks - the empty-body test below covers the
  // below-floor path separately.
  const BODY =
    'This is a short body now, but padded out well past the minimum embeddable length so the real chunk-and-index path actually executes in this test.';

  const content = {
    id: 'content-1',
    userId: 'u-1',
    userIntegrationId: 'ui-1',
    content: { body: BODY },
    searchableText: BODY,
  } as any;

  const attachment = {
    attachmentId: 'att-1',
    chunkSize: null,
    chunkOverlap: null,
    embeddingConfig: {
      id: 'ec-1',
      provider: 'openai',
      model: 'fake-embedding',
      baseUrl: null,
      chunkSize: null,
      chunkOverlap: null,
      apiKey: null,
    },
  };

  function makeService(overrides: Partial<Record<string, any>> = {}) {
    const userIntegrationEmbeddingConfigService = {
      readManyAttached: jest.fn().mockResolvedValue([attachment]),
      ...overrides.userIntegrationEmbeddingConfigService,
    };
    const embeddingOpenSearchService = {
      deleteChunksByContentId: jest.fn().mockResolvedValue(undefined),
      indexChunks: jest.fn().mockResolvedValue(undefined),
      ...overrides.embeddingOpenSearchService,
    };
    const userIntegrationContentService = {
      readMany: jest.fn(),
    };
    const logger = { warnWithContext: jest.fn(), logWithContext: jest.fn() };
    const contextService = { getLoggingContext: () => ({}) };

    const service = new EmbeddingIndexerService(
      userIntegrationEmbeddingConfigService as any,
      embeddingOpenSearchService as any,
      userIntegrationContentService as any,
      logger as any,
      contextService as any,
    );

    return {
      service,
      embeddingOpenSearchService,
      userIntegrationEmbeddingConfigService,
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    (chunkText as jest.Mock).mockReturnValue([
      { chunkIndex: 0, chunkStart: 0, chunkEnd: 5, chunkText: 'short' },
    ]);
    (buildEmbeddings as jest.Mock).mockResolvedValue({
      embedDocuments: jest.fn().mockResolvedValue([[0.1, 0.2]]),
    });
  });

  it('deletes existing chunks for this content/config pair before writing new ones', async () => {
    const { service, embeddingOpenSearchService } = makeService();

    await service.indexOne(content);

    const deleteCall =
      embeddingOpenSearchService.deleteChunksByContentId.mock
        .invocationCallOrder[0];
    const indexCall =
      embeddingOpenSearchService.indexChunks.mock.invocationCallOrder[0];

    expect(
      embeddingOpenSearchService.deleteChunksByContentId,
    ).toHaveBeenCalledWith('ec-1', 'content-1');
    expect(embeddingOpenSearchService.indexChunks).toHaveBeenCalled();
    expect(deleteCall).toBeLessThan(indexCall);
  });

  it('still deletes old chunks even when the new content has no body (so stale chunks are not left behind)', async () => {
    const { service, embeddingOpenSearchService } = makeService();
    const emptyContent = {
      ...content,
      content: { body: '' },
      searchableText: '',
    };

    await service.indexOne(emptyContent);

    expect(
      embeddingOpenSearchService.deleteChunksByContentId,
    ).toHaveBeenCalledWith('ec-1', 'content-1');
    expect(embeddingOpenSearchService.indexChunks).not.toHaveBeenCalled();
  });

  it('one config failing to embed does not block the others', async () => {
    const secondAttachment = {
      ...attachment,
      attachmentId: 'att-2',
      embeddingConfig: { ...attachment.embeddingConfig, id: 'ec-2' },
    };
    const {
      service,
      embeddingOpenSearchService,
      userIntegrationEmbeddingConfigService,
    } = makeService();
    userIntegrationEmbeddingConfigService.readManyAttached.mockResolvedValue([
      attachment,
      secondAttachment,
    ]);
    embeddingOpenSearchService.deleteChunksByContentId
      .mockRejectedValueOnce(new Error('es down'))
      .mockResolvedValueOnce(undefined);

    await service.indexOne(content);

    expect(
      embeddingOpenSearchService.deleteChunksByContentId,
    ).toHaveBeenCalledTimes(2);
  });

  it('deleteOne cascades a delete-by-content-id to every attached embedding config', async () => {
    const secondAttachment = {
      ...attachment,
      attachmentId: 'att-2',
      embeddingConfig: { ...attachment.embeddingConfig, id: 'ec-2' },
    };
    const {
      service,
      embeddingOpenSearchService,
      userIntegrationEmbeddingConfigService,
    } = makeService();
    userIntegrationEmbeddingConfigService.readManyAttached.mockResolvedValue([
      attachment,
      secondAttachment,
    ]);

    await service.deleteOne(content);

    expect(
      embeddingOpenSearchService.deleteChunksByContentId,
    ).toHaveBeenCalledWith('ec-1', 'content-1');
    expect(
      embeddingOpenSearchService.deleteChunksByContentId,
    ).toHaveBeenCalledWith('ec-2', 'content-1');
  });
});
