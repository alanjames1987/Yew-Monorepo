import {
  SEARCH_RAG_INSTRUCTIONS,
  SEARCH_RAG_MAX_CONTEXT_TOKENS,
  SEARCH_RAG_MAX_PASSAGE_TOKENS,
  RagSource,
  buildSearchRagSystemPrompt,
  buildSearchRagUserPrompt,
  estimateTokens,
  searchRagStatus,
} from './search-rag.prompt';

// ~4 chars/token - the documented estimate buildSearchRagUserPrompt uses
// (see CHARS_PER_TOKEN in search-rag.prompt.ts).
const CHARS_PER_TOKEN = 4;
const MAX_PASSAGE_CHARS = SEARCH_RAG_MAX_PASSAGE_TOKENS * CHARS_PER_TOKEN;

function source(
  overrides: {
    content?: Record<string, any>;
    passage?: string | null;
  } = {},
): RagSource {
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

describe('buildSearchRagSystemPrompt', () => {
  it('puts the personality before the fixed instructions', () => {
    expect(buildSearchRagSystemPrompt('Be terse.')).toBe(
      `Be terse.\n\n${SEARCH_RAG_INSTRUCTIONS}`,
    );
  });

  it('uses only the instructions with no personality', () => {
    expect(buildSearchRagSystemPrompt(null)).toBe(SEARCH_RAG_INSTRUCTIONS);
    expect(buildSearchRagSystemPrompt('   ')).toBe(SEARCH_RAG_INSTRUCTIONS);
  });
});

describe('buildSearchRagUserPrompt', () => {
  it('numbers each source with its source, title and date, using the passage text', () => {
    const { prompt, includedCount, droppedCount } = buildSearchRagUserPrompt(
      'plans',
      [
        source({ passage: 'First matched passage' }),
        source({
          content: {
            integrationDomain: 'slack',
            externalTimestamp: null,
            content: {},
          },
          passage: 'Second matched passage',
        }),
      ],
    );

    expect(includedCount).toBe(2);
    expect(droppedCount).toBe(0);
    expect(prompt).toContain('Search query: plans');
    expect(prompt).toContain(
      '[1] source: gmail title: Planning date: 2026-01-02T03:04:05.000Z\nFirst matched passage',
    );
    expect(prompt).toContain('[2] source: slack\nSecond matched passage');
  });

  it('names each source by its title even when the passage does not contain it', () => {
    const { prompt } = buildSearchRagUserPrompt('ben accounting job', [
      source({
        content: {
          integrationDomain: 'jellyfin',
          externalTimestamp: null,
          content: {
            title: 'Parks and Recreation - S04E10 - Citizen Knope [eng]',
          },
        },
        passage: "I'm about to take a job doing in-house accounting",
      }),
    ]);

    expect(prompt).toContain(
      "[1] source: jellyfin title: Parks and Recreation - S04E10 - Citizen Knope [eng]\nI'm about to take a job doing in-house accounting",
    );
  });

  it('prefers title over subject and keeps the header on one line', () => {
    const { prompt } = buildSearchRagUserPrompt('plans', [
      source({
        content: {
          externalTimestamp: null,
          content: { title: 'Line one\n  line two', subject: 'Ignored' },
        },
      }),
    ]);

    expect(prompt).toContain(
      '[1] source: gmail title: Line one line two\nThe relevant passage',
    );
    expect(prompt).not.toContain('Ignored');
  });

  it('prefers the passage over searchableText', () => {
    const { prompt } = buildSearchRagUserPrompt('plans', [
      source({
        content: { searchableText: 'Full document searchable text' },
        passage: 'Just the relevant passage',
      }),
    ]);

    expect(prompt).toContain('Just the relevant passage');
    expect(prompt).not.toContain('Full document searchable text');
  });

  it('falls back to searchableText when there is no passage', () => {
    const { prompt } = buildSearchRagUserPrompt('plans', [
      source({ passage: null }),
    ]);

    expect(prompt).toContain('Quarterly planning notes');
  });

  it('falls back to the content JSON when there is no passage or searchable text', () => {
    const { prompt } = buildSearchRagUserPrompt('plans', [
      source({ content: { searchableText: null }, passage: null }),
    ]);

    expect(prompt).toContain('{"subject":"Planning"}');
  });

  it('truncates a single long passage to the per-passage budget', () => {
    const long = 'a'.repeat(MAX_PASSAGE_CHARS + 500);
    const { prompt } = buildSearchRagUserPrompt('plans', [
      source({ passage: long }),
    ]);

    expect(prompt).toContain(`${'a'.repeat(MAX_PASSAGE_CHARS)}...`);
    expect(prompt).not.toContain('a'.repeat(MAX_PASSAGE_CHARS + 1));
  });

  it('drops the lowest-ranked passages once the token budget is spent, reporting droppedCount', () => {
    const long = 'b'.repeat(MAX_PASSAGE_CHARS);
    const perBlockTokens = estimateTokens(long);
    const count = Math.ceil(SEARCH_RAG_MAX_CONTEXT_TOKENS / perBlockTokens) + 3;
    const sources = Array.from({ length: count }, () =>
      source({ passage: long }),
    );

    const { prompt, includedCount, droppedCount } = buildSearchRagUserPrompt(
      'plans',
      sources,
    );

    expect(includedCount).toBeLessThan(count);
    expect(includedCount).toBeGreaterThan(0);
    expect(droppedCount).toBe(count - includedCount);
    expect(prompt).toContain(`[${includedCount}]`);
    expect(prompt).not.toContain(`[${includedCount + 1}]`);
    expect(estimateTokens(prompt)).toBeLessThan(
      SEARCH_RAG_MAX_CONTEXT_TOKENS + perBlockTokens,
    );
  });
});

describe('searchRagStatus', () => {
  it('reads as "<outcome> from N results"', () => {
    expect(searchRagStatus('processed', 12)).toBe('processed from 12 results');
    expect(searchRagStatus('failed', 1)).toBe('failed from 1 result');
    expect(searchRagStatus('skipped', 0)).toBe('skipped from 0 results');
  });
});
