import { Knob } from './types';

/**
 * TODO: indexing knob - nested passage-chunking of content.body/searchableText
 * for BM25 (the passage-retrieval technique), scored via inner_hits +
 * score_mode: max. Same prerequisite as bm25-length-norm.ts: needs a new
 * mapping + reindex via the backend reindex API, plus a rewrite of the
 * query in search.service.ts to use the nested field instead of (or
 * alongside) the flat fields. Larger lift than any other knob here - the
 * ticket recommends trying this only after the scoring + bm25-b passes,
 * not first.
 */
export const passageChunking: Knob<{ chunkSize: number; chunkOverlap: number }> = {
  name: 'nested passage chunking for BM25',
  category: 'indexing',
  candidates: [
    { chunkSize: 200, chunkOverlap: 50 },
    { chunkSize: 400, chunkOverlap: 100 },
  ],

  async apply(_value): Promise<unknown> {
    throw new Error('not yet implemented - depends on the reindex API (Trello epic step 3)');
  },

  async revert(_revertToken: unknown): Promise<void> {
    // no-op by design - see comment above
  },
};
