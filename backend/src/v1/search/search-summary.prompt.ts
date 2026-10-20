import { UserIntegrationContent } from '../user-integration-content/user-integration-content.service';

// Everything the summarizing call sends the model lives here, so it can
// be tuned in one place. The rag_config's prompt is a personality (no
// placeholders) and goes first; the fixed instructions below say what to
// do with the results.

export const SEARCH_SUMMARY_INSTRUCTIONS = [
  'You summarize search results for the user who ran the search.',
  'Answer the search query using only the numbered results below.',
  'If the results do not answer it, say so plainly instead of guessing.',
  'Cite the results you rely on by number, like [2].',
  'Keep it short: a few sentences, or a brief list when that reads better.',
].join(' ');

// Caps on how much result text goes into one request - generous, since
// more context makes a better summary, but bounded so a large page of
// long results can't overflow a model's context window. Roughly 4
// characters per token: ~15k tokens of results in total.
export const SEARCH_SUMMARY_MAX_TOTAL_CHARS = 60_000;
export const SEARCH_SUMMARY_MAX_RESULT_CHARS = 6_000;

// The response length cap and per-call timeout for the summary itself
export const SEARCH_SUMMARY_MAX_TOKENS = 1024;
export const SEARCH_SUMMARY_TIMEOUT_MS = 120_000;

export function buildSearchSummarySystemPrompt(
  personality: string | null,
): string {
  return personality?.trim()
    ? `${personality.trim()}\n\n${SEARCH_SUMMARY_INSTRUCTIONS}`
    : SEARCH_SUMMARY_INSTRUCTIONS;
}

// searchableText is the plain text each integration extracts for search;
// fall back to the raw content JSON for anything that has none.
function resultText(result: UserIntegrationContent): string {
  const text = result.searchableText?.trim()
    ? result.searchableText
    : JSON.stringify(result.content ?? {});
  return text.length > SEARCH_SUMMARY_MAX_RESULT_CHARS
    ? `${text.slice(0, SEARCH_SUMMARY_MAX_RESULT_CHARS)}...`
    : text;
}

function resultHeader(result: UserIntegrationContent, number: number): string {
  const parts = [`[${number}]`, `source: ${result.integrationDomain}`];
  if (result.externalTimestamp) {
    parts.push(`date: ${new Date(result.externalTimestamp).toISOString()}`);
  }
  return parts.join(' ');
}

// Results are added in rank order until the total budget runs out, so a
// cap drops the lowest-ranked results rather than truncating every one.
export function buildSearchSummaryUserPrompt(
  q: string,
  results: UserIntegrationContent[],
): { prompt: string; includedCount: number } {
  const blocks: string[] = [];
  let used = 0;

  for (const [index, result] of results.entries()) {
    const block = `${resultHeader(result, index + 1)}\n${resultText(result)}`;
    if (
      blocks.length > 0 &&
      used + block.length > SEARCH_SUMMARY_MAX_TOTAL_CHARS
    ) {
      break;
    }
    blocks.push(block);
    used += block.length;
  }

  return {
    prompt: `Search query: ${q}\n\nResults:\n\n${blocks.join('\n\n')}`,
    includedCount: blocks.length,
  };
}

export type SearchSummaryOutcome = 'processed' | 'failed' | 'skipped';

// The human-readable `status` returned alongside the summary, e.g.
// "processed from 12 results"
export function searchSummaryStatus(
  outcome: SearchSummaryOutcome,
  resultCount: number,
): string {
  return `${outcome} from ${resultCount} ${resultCount === 1 ? 'result' : 'results'}`;
}
