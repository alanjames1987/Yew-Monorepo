import { patchSearchService, restoreSearchService } from '../lib/source-patch';
import { Knob } from './types';

const PATTERN = /'content\.title\^\d+(\.\d+)?'/;

/**
 * Currently ^5 in search.service.ts's multi_match fields list - live-tested
 * this session that ^1.2 fixes the "Scott Axel" ranking without regressing
 * a title-driven sanity query. Candidates span that tested range plus a
 * couple of intermediate points.
 */
export const titleBoost: Knob<number> = {
  name: 'content.title boost weight',
  category: 'scoring',
  candidates: [3, 2, 1.5, 1.2, 1],

  async apply(value: number) {
    return patchSearchService(PATTERN, `'content.title^${value}'`);
  },

  async revert(revertToken: unknown) {
    restoreSearchService(revertToken as string, PATTERN);
  },
};
