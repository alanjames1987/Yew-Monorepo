import { patchSearchService, restoreSearchService } from '../lib/source-patch';
import { Knob } from './types';

const PATTERN = /const IDENTITY_BOOST_DEFAULT = \d+(\.\d+)?;/;

export const identityBoostDefault: Knob<number> = {
  name: 'IDENTITY_BOOST_DEFAULT',
  category: 'scoring',
  candidates: [3, 5, 8, 12],

  async apply(value: number) {
    return patchSearchService(PATTERN, `const IDENTITY_BOOST_DEFAULT = ${value};`);
  },

  async revert(revertToken: unknown) {
    restoreSearchService(revertToken as string, PATTERN);
  },
};
