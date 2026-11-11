import { Knob } from './types';
import { titleBoost } from './title-boost';
import { multiMatchType } from './multi-match-type';
import { identityBoostDefault } from './identity-boost';
import { bm25LengthNorm } from './bm25-length-norm';
import { passageChunking } from './passage-chunking';

/**
 * Ordered per the ticket's step 5/6 guidance: scoring knobs (fast, no
 * reindex) first, indexing knobs (slow, require a reindex) second. Once
 * the indexing pass lands, loop.ts should run the scoring knobs again -
 * a new index shape likely shifts what the best scoring values are.
 */
export const scoringKnobs: Knob<any>[] = [titleBoost, multiMatchType, identityBoostDefault];

export const indexingKnobs: Knob<any>[] = [bm25LengthNorm, passageChunking];
