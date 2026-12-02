import { SearchService } from './search.service';

// buildChunkPhraseShoulds is a private method with no dependencies, so it's
// exercised directly via an otherwise-unwired instance. It governs the phrase
// boosts both the chunk engine and passage selection send to OpenSearch.
function build(query: string, field?: string): Record<string, any>[] {
  const service = new SearchService(
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any,
    undefined as any,
  );
  return (service as any).buildChunkPhraseShoulds(query, field);
}

// Pull out the phrase string + boost of each match_phrase clause for a field.
function phrases(
  clauses: Record<string, any>[],
  field = 'chunkText',
): { query: string; boost: number }[] {
  return clauses.map((c) => c.match_phrase[field]);
}

describe('buildChunkPhraseShoulds', () => {
  it('always includes the whole-query phrase at boost 3', () => {
    const p = phrases(build('qi march hare'));
    expect(p[0]).toEqual({ query: 'qi march hare', boost: 3 });
  });

  it('leaves 1-2 term queries as the whole-query phrase only', () => {
    expect(phrases(build('hare'))).toEqual([{ query: 'hare', boost: 3 }]);
    expect(phrases(build('march hare'))).toEqual([
      { query: 'march hare', boost: 3 },
    ]);
  });

  it('adds each adjacent content bigram at boost 2 for 3+ term queries', () => {
    const p = phrases(build('qi march hare'));
    expect(p).toEqual([
      { query: 'qi march hare', boost: 3 },
      { query: 'qi march', boost: 2 },
      { query: 'march hare', boost: 2 },
    ]);
  });

  it('skips bigrams that contain a stopword on either side', () => {
    // "Who are the panelists in the QI episode with the muddled theme" - only
    // the content adjacencies survive; the stopword bigrams ("who are",
    // "in the", "with the"...) are dropped.
    const p = phrases(build('who are the panelists in the qi muddled theme'));
    const bigrams = p.slice(1).map((x) => x.query);
    expect(bigrams).toEqual(['qi muddled', 'muddled theme']);
    expect(bigrams).not.toContain('who are');
    expect(bigrams).not.toContain('in the');
  });

  it('is case-insensitive about stopwords', () => {
    const bigrams = phrases(build('The Quick Brown'))
      .slice(1)
      .map((x) => x.query);
    // "The" (stopword) kills "The Quick"; "Quick Brown" survives.
    expect(bigrams).toEqual(['Quick Brown']);
  });

  it('honors the field argument (used by getBestPassages)', () => {
    const clauses = build('qi march hare', 'chunkText');
    expect(clauses[0].match_phrase.chunkText).toBeDefined();
  });
});
