import {
  SEARCH_SUMMARY_INSTRUCTIONS,
  SEARCH_SUMMARY_MAX_CONTEXT_TOKENS,
  SEARCH_SUMMARY_MAX_PASSAGE_TOKENS,
  SummarySource,
  buildSearchSummarySystemPrompt,
  buildSearchSummaryUserPrompt,
  estimateTokens,
  searchSummaryStatus,
} from './search-summary.prompt';

// ~4 chars/token - the documented estimate buildSearchSummaryUserPrompt uses
// (see CHARS_PER_TOKEN in search-summary.prompt.ts).
const CHARS_PER_TOKEN = 4;
const MAX_PASSAGE_CHARS = SEARCH_SUMMARY_MAX_PASSAGE_TOKENS * CHARS_PER_TOKEN;

function source(
  overrides: {
    content?: Record<string, any>;
    passage?: string | null;
  } = {},
): SummarySource {
  return {
    content: {
      id: 'content-1',
      integrationDomain: 'gmail',
      externalTimestamp: new Date('2026-01-02T03:04:05.000Z'),
      searchableText: 'Quarterly planning notes',
      content: { subject: 'Planning' },
      ...overrides.content,
    } as any,
    passage:
      overrides.passage === undefined
        ? 'The relevant passage'
        : overrides.passage,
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
  it('numbers each source with its source and date, using the passage text', () => {
    const { prompt, includedCount, droppedCount } =
      buildSearchSummaryUserPrompt('plans', [
        source({ passage: 'First matched passage' }),
        source({
          content: { integrationDomain: 'slack', externalTimestamp: null },
          passage: 'Second matched passage',
        }),
      ]);

    expect(includedCount).toBe(2);
    expect(droppedCount).toBe(0);
    expect(prompt).toContain('Search query: plans');
    expect(prompt).toContain(
      '[1] source: gmail date: 2026-01-02T03:04:05.000Z\nFirst matched passage',
    );
    expect(prompt).toContain('[2] source: slack\nSecond matched passage');
  });

  it('prefers the passage over searchableText', () => {
    const { prompt } = buildSearchSummaryUserPrompt('plans', [
      source({
        content: { searchableText: 'Full document searchable text' },
        passage: 'Just the relevant passage',
      }),
    ]);

    expect(prompt).toContain('Just the relevant passage');
    expect(prompt).not.toContain('Full document searchable text');
  });

  it('falls back to searchableText when there is no passage', () => {
    const { prompt } = buildSearchSummaryUserPrompt('plans', [
      source({ passage: null }),
    ]);

    expect(prompt).toContain('Quarterly planning notes');
  });

  it('falls back to the content JSON when there is no passage or searchable text', () => {
    const { prompt } = buildSearchSummaryUserPrompt('plans', [
      source({ content: { searchableText: null }, passage: null }),
    ]);

    expect(prompt).toContain('{"subject":"Planning"}');
  });

  it('truncates a single long passage to the per-passage budget', () => {
    const long = 'a'.repeat(MAX_PASSAGE_CHARS + 500);
    const { prompt } = buildSearchSummaryUserPrompt('plans', [
      source({ passage: long }),
    ]);

    expect(prompt).toContain(`${'a'.repeat(MAX_PASSAGE_CHARS)}...`);
    expect(prompt).not.toContain('a'.repeat(MAX_PASSAGE_CHARS + 1));
  });

  it('drops the lowest-ranked passages once the token budget is spent, reporting droppedCount', () => {
    const long = 'b'.repeat(MAX_PASSAGE_CHARS);
    const perBlockTokens = estimateTokens(long);
    const count =
      Math.ceil(SEARCH_SUMMARY_MAX_CONTEXT_TOKENS / perBlockTokens) + 3;
    const sources = Array.from({ length: count }, () =>
      source({ passage: long }),
    );

    const { prompt, includedCount, droppedCount } =
      buildSearchSummaryUserPrompt('plans', sources);

    expect(includedCount).toBeLessThan(count);
    expect(includedCount).toBeGreaterThan(0);
    expect(droppedCount).toBe(count - includedCount);
    expect(prompt).toContain(`[${includedCount}]`);
    expect(prompt).not.toContain(`[${includedCount + 1}]`);
    expect(estimateTokens(prompt)).toBeLessThan(
      SEARCH_SUMMARY_MAX_CONTEXT_TOKENS + perBlockTokens,
    );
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
