import {
  SEARCH_SUMMARY_INSTRUCTIONS,
  SEARCH_SUMMARY_MAX_RESULT_CHARS,
  SEARCH_SUMMARY_MAX_TOTAL_CHARS,
  buildSearchSummarySystemPrompt,
  buildSearchSummaryUserPrompt,
  searchSummaryStatus,
} from './search-summary.prompt';

function result(overrides: Record<string, any> = {}): any {
  return {
    id: 'content-1',
    integrationDomain: 'gmail',
    externalTimestamp: new Date('2026-01-02T03:04:05.000Z'),
    searchableText: 'Quarterly planning notes',
    content: { subject: 'Planning' },
    ...overrides,
  };
}

describe('buildSearchSummarySystemPrompt', () => {
  it('puts the personality before the fixed instructions', () => {
    expect(buildSearchSummarySystemPrompt('Be terse.')).toBe(
      `Be terse.\n\n${SEARCH_SUMMARY_INSTRUCTIONS}`,
    );
  });

  it('uses only the instructions with no personality', () => {
    expect(buildSearchSummarySystemPrompt(null)).toBe(
      SEARCH_SUMMARY_INSTRUCTIONS,
    );
    expect(buildSearchSummarySystemPrompt('   ')).toBe(
      SEARCH_SUMMARY_INSTRUCTIONS,
    );
  });
});

describe('buildSearchSummaryUserPrompt', () => {
  it('numbers each result with its source and date', () => {
    const { prompt, includedCount } = buildSearchSummaryUserPrompt('plans', [
      result(),
      result({ integrationDomain: 'slack', externalTimestamp: null }),
    ]);

    expect(includedCount).toBe(2);
    expect(prompt).toContain('Search query: plans');
    expect(prompt).toContain(
      '[1] source: gmail date: 2026-01-02T03:04:05.000Z\nQuarterly planning notes',
    );
    expect(prompt).toContain('[2] source: slack\nQuarterly planning notes');
  });

  it('falls back to the content JSON when there is no searchable text', () => {
    const { prompt } = buildSearchSummaryUserPrompt('plans', [
      result({ searchableText: null }),
    ]);

    expect(prompt).toContain('{"subject":"Planning"}');
  });

  it('truncates a single long result', () => {
    const long = 'a'.repeat(SEARCH_SUMMARY_MAX_RESULT_CHARS + 500);
    const { prompt } = buildSearchSummaryUserPrompt('plans', [
      result({ searchableText: long }),
    ]);

    expect(prompt).toContain(
      `${'a'.repeat(SEARCH_SUMMARY_MAX_RESULT_CHARS)}...`,
    );
    expect(prompt).not.toContain(
      'a'.repeat(SEARCH_SUMMARY_MAX_RESULT_CHARS + 1),
    );
  });

  it('drops the lowest-ranked results once the total budget is spent', () => {
    const long = 'b'.repeat(SEARCH_SUMMARY_MAX_RESULT_CHARS);
    const count =
      Math.ceil(
        SEARCH_SUMMARY_MAX_TOTAL_CHARS / SEARCH_SUMMARY_MAX_RESULT_CHARS,
      ) + 3;
    const results = Array.from({ length: count }, () =>
      result({ searchableText: long }),
    );

    const { prompt, includedCount } = buildSearchSummaryUserPrompt(
      'plans',
      results,
    );

    expect(includedCount).toBeLessThan(count);
    expect(includedCount).toBeGreaterThan(0);
    expect(prompt).toContain(`[${includedCount}]`);
    expect(prompt).not.toContain(`[${includedCount + 1}]`);
    expect(prompt.length).toBeLessThan(SEARCH_SUMMARY_MAX_TOTAL_CHARS + 500);
  });
});

describe('searchSummaryStatus', () => {
  it('reads as "<outcome> from N results"', () => {
    expect(searchSummaryStatus('processed', 12)).toBe(
      'processed from 12 results',
    );
    expect(searchSummaryStatus('failed', 1)).toBe('failed from 1 result');
    expect(searchSummaryStatus('skipped', 0)).toBe('skipped from 0 results');
  });
});
