/**
 * Uses the REAL chunkText()/extractEntities() (not mocked) - both are
 * pure, fast, and already independently unit-tested (chunk.ts has its own
 * coverage; entity-extraction.spec.ts covers extractEntities directly).
 * What this file verifies is the indexer's own job: combining both
 * passes into the right ContentChunkDocument shape, with per-type chunk
 * indices, and deleting stale chunks before writing new ones.
 */

import { ContentChunkIndexerService } from './content-chunk-indexer.service';

describe('ContentChunkIndexerService.indexOne', () => {
  function makeService(overrides: Partial<Record<string, any>> = {}) {
    const contentChunkOpenSearchService = {
      deleteChunksByContentId: jest.fn().mockResolvedValue(undefined),
      indexChunks: jest.fn().mockResolvedValue(undefined),
      ...overrides.contentChunkOpenSearchService,
    };
    const logger = { logWithContext: jest.fn() };
    const contextService = { getLoggingContext: () => ({}) };

    const service = new ContentChunkIndexerService(
      contentChunkOpenSearchService as any,
      logger as any,
      contextService as any,
    );

    return { service, contentChunkOpenSearchService };
  }

  const baseContent = {
    id: 'content-1',
    userId: 'u-1',
    userIntegrationId: 'ui-1',
    integrationDomain: 'gmail',
  };

  it('deletes existing chunks before indexing new ones, even when there is nothing to re-index', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: {},
      searchableText: '',
    } as any);

    expect(
      contentChunkOpenSearchService.deleteChunksByContentId,
    ).toHaveBeenCalledWith('content-1');
    expect(contentChunkOpenSearchService.indexChunks).not.toHaveBeenCalled();
  });

  it('is a no-op (besides the delete) for empty text', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: { body: '' },
      searchableText: null,
    } as any);

    expect(contentChunkOpenSearchService.indexChunks).not.toHaveBeenCalled();
  });

  it('prefers searchableText over content.body as the text source', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: { body: 'short body' },
      searchableText: 'Contact scott.axel@example.com for the real content.',
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    const emailChunk = documents.find((d: any) => d.chunkType === 'email');
    expect(emailChunk.chunkText).toBe('scott.axel@example.com');
  });

  it('produces a prose chunk and an email chunk, both carrying the content/user/integration ids', async () => {
    const { service, contentChunkOpenSearchService } = makeService();
    const text =
      'Please reach out to scott.axel@example.com about the proposal.';

    await service.indexOne({
      ...baseContent,
      content: {},
      searchableText: text,
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    expect(documents.length).toBeGreaterThanOrEqual(2);

    for (const doc of documents) {
      expect(doc.contentId).toBe('content-1');
      expect(doc.userId).toBe('u-1');
      expect(doc.userIntegrationId).toBe('ui-1');
      expect(doc.integrationDomain).toBe('gmail');
    }

    const proseChunk = documents.find((d: any) => d.chunkType === 'prose');
    expect(proseChunk.chunkText).toBe(text);
    expect(proseChunk.chunkIndex).toBe(0);

    const emailChunk = documents.find((d: any) => d.chunkType === 'email');
    expect(emailChunk.chunkText).toBe('scott.axel@example.com');
    expect(emailChunk.chunkIndex).toBe(0);
  });

  it('produces a title chunk when content.title is present', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: {
        title: 'Q3 Platform Migration Project Kickoff',
        body: 'irrelevant',
      },
      searchableText:
        'Q3 Platform Migration Project Kickoff some body text here',
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    const titleChunk = documents.find((d: any) => d.chunkType === 'title');
    expect(titleChunk.chunkText).toBe('Q3 Platform Migration Project Kickoff');
    expect(titleChunk.chunkIndex).toBe(0);
  });

  it('omits the title chunk when there is no title', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: {},
      searchableText: 'some body text with no title field at all',
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    expect(documents.find((d: any) => d.chunkType === 'title')).toBeUndefined();
  });

  it('produces a source-segment chunk from the last path segment of content.source', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: { source: '/mnt/shared/reports/report-Q3-2024-final.pdf' },
      searchableText: 'some body text',
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    const sourceChunk = documents.find(
      (d: any) => d.chunkType === 'source-segment',
    );
    expect(sourceChunk.chunkText).toBe('report-Q3-2024-final.pdf');
  });

  it('omits the source-segment chunk when source has no meaningful segment', async () => {
    const { service, contentChunkOpenSearchService } = makeService();

    await service.indexOne({
      ...baseContent,
      content: { source: '' },
      searchableText: 'some body text',
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    expect(
      documents.find((d: any) => d.chunkType === 'source-segment'),
    ).toBeUndefined();
  });

  it('gives each entity type its own independent chunkIndex counter, not a shared one', async () => {
    const { service, contentChunkOpenSearchService } = makeService();
    const text =
      'Contact a@example.com or b@example.com or c@example.com, or call (555) 123-4567.';

    await service.indexOne({
      ...baseContent,
      content: {},
      searchableText: text,
    } as any);

    const documents =
      contentChunkOpenSearchService.indexChunks.mock.calls[0][0];
    const emailChunks = documents.filter((d: any) => d.chunkType === 'email');
    const phoneChunks = documents.filter((d: any) => d.chunkType === 'phone');

    expect(emailChunks.map((d: any) => d.chunkIndex)).toEqual([0, 1, 2]);
    expect(phoneChunks.map((d: any) => d.chunkIndex)).toEqual([0]);
  });
});
