import { Knob } from './types';

/**
 * TODO: indexing knob, not a source-patch knob - requires a custom
 * OpenSearch `similarity` on content.body/searchableText (lower `b`,
 * keeping content.title at default/higher) via a new index + reindex +
 * alias-swap, not a code constant. Depends on 05-reindex/reindex-from-postgres.ts
 * calling the new backend reindex API (Trello epic step 3) once it exists.
 * apply() should: build the candidate mapping, call the reindex API against
 * a new index name, and return that index name so run-eval can point at it
 * before any alias swap. revert() is a no-op - the old alias is left alone
 * until a human promotes the new index, per the safe pattern in the ticket.
 */
export const bm25LengthNorm: Knob<number> = {
  name: 'content.body BM25 b parameter',
  category: 'indexing',
  candidates: [0.75, 0.5, 0.3, 0.2],

  async apply(_value: number): Promise<unknown> {
    throw new Error('not yet implemented - depends on the reindex API (Trello epic step 3)');
  },

  async revert(_revertToken: unknown): Promise<void> {
    // no-op by design - see comment above
  },
};
