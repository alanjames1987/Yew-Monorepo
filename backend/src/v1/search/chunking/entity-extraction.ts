export type EntityType = 'email' | 'phone' | 'url' | 'address';

export interface ExtractedEntity {
  type: EntityType;
  value: string;
  start: number;
  end: number;
}

// Deliberately regex/pattern-based, not NER/ML - good enough for the
// "exact-match-worthy substring" entities (email, phone, URL) that have a
// well-defined, low-variance shape. Street addresses are the fuzziest of
// the four (free-text format varies hugely) - this pattern only catches
// the common "<number> <street name> <suffix>" shape and is explicitly a
// best-effort heuristic, not a full address parser. See the Trello epic
// this was built for (chunk-based BM25 + collapse + RRF rearchitecture).
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// +1-prefixed or bare 10-digit US-shaped numbers, with optional
// parens/dots/dashes/spaces as separators. US-centric by design - this
// product's real data skews US (see golden-set generation) - not a
// general international phone parser.
const PHONE_PATTERN = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;

// http(s):// or bare www.-prefixed URLs. Trailing sentence punctuation
// (".", ",", ")", etc.) is stripped after matching, since a URL at the
// end of a sentence greedily swallows the period otherwise.
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
const URL_TRAILING_PUNCTUATION = /[.,;:!?)\]'"]+$/;

// "<house number> <1-5 word street name> <suffix>", optionally followed
// by an apartment/suite/unit designator. Case-insensitive match, suffix
// list covers the common US abbreviations and their full forms.
// The trailing `\b` after the suffix alternation is load-bearing - without
// it, a short abbreviation like "Pl"/"St"/"Rd" matches as a PREFIX of an
// unrelated longer word (e.g. "Pl" inside "Please"), silently absorbing
// the rest of that word into the match. Confirmed by a failing test.
const ADDRESS_PATTERN = new RegExp(
  "\\b\\d{1,6}\\s+(?:[A-Za-z0-9.'-]+\\s+){1,5}" +
    '(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|' +
    'Court|Ct|Way|Place|Pl|Parkway|Pkwy|Circle|Cir|Terrace|Ter|' +
    'Highway|Hwy|Trail|Trl)\\b\\.?' +
    '(?:\\s*,?\\s*(?:Apt|Suite|Ste|Unit|#)\\s*[\\w-]+)?',
  'gi',
);

function extractByPattern(
  text: string,
  pattern: RegExp,
  type: EntityType,
  transformValue: (
    value: string,
    start: number,
    end: number,
  ) => { value: string; end: number } = (value, _start, end) => ({
    value,
    end,
  }),
): ExtractedEntity[] {
  const entities: ExtractedEntity[] = [];
  for (const match of text.matchAll(pattern)) {
    if (match.index === undefined) continue;
    const { value, end } = transformValue(
      match[0],
      match.index,
      match.index + match[0].length,
    );
    if (!value) continue;
    entities.push({ type, value, start: match.index, end });
  }
  return entities;
}

/**
 * Pulls structured, exact-match-worthy entities out of a document's text -
 * domain-agnostic, works on any BaseContent text regardless of which
 * integration produced it. Each returned entity is a candidate for its
 * own dedicated BM25 chunk (see the chunk-based search rearchitecture
 * epic). Does not lowercase or otherwise normalize - that's the indexing
 * layer's job (same split of responsibility as Identity.value).
 */
/**
 * The last non-empty path/URL segment of a `source` field - domain-agnostic
 * on purpose (see the Trello epic discussion): rather than a per-domain
 * "FTP files have a filename" special case, every domain's `source` is
 * either a URL or a file path, and both have a meaningful last segment
 * (a crawled page's slug, an FTP file's basename). Query string/fragment
 * are stripped first so "?utm_source=..." noise never becomes the
 * "segment". Decodes %-escapes for readability (e.g. "%20" -> " ").
 * Returns null for a source with no segment worth indexing (empty, or
 * just "/") - callers should skip creating a chunk in that case.
 */
export function lastPathSegment(source: string): string | null {
  if (!source) return null;

  const withoutQueryOrFragment = source.split(/[?#]/)[0];
  const segments = withoutQueryOrFragment.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const last = segments[segments.length - 1];
  try {
    return decodeURIComponent(last);
  } catch {
    // Malformed %-escape - fall back to the raw segment rather than throw.
    return last;
  }
}

export function extractEntities(text: string): ExtractedEntity[] {
  if (!text) return [];

  return [
    ...extractByPattern(text, EMAIL_PATTERN, 'email'),
    ...extractByPattern(text, PHONE_PATTERN, 'phone'),
    ...extractByPattern(text, URL_PATTERN, 'url', (value, start) => {
      const trimmed = value.replace(URL_TRAILING_PUNCTUATION, '');
      return { value: trimmed, end: start + trimmed.length };
    }),
    ...extractByPattern(text, ADDRESS_PATTERN, 'address', (value, start) => {
      const trimmed = value.trimEnd();
      return { value: trimmed, end: start + trimmed.length };
    }),
  ];
}
