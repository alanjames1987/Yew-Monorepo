// Verbatim copy of backend/src/v1/search/chunking/entity-extraction.ts -
// duplicated deliberately rather than imported, since this lab project
// doesn't otherwise depend on backend/src (see lib/identity-backfill.ts
// for the same pattern). Keep this in sync with the backend file if it
// changes - this is the backfill target for EXISTING content, not a
// second implementation the backend is expected to call.

export type EntityType = 'email' | 'phone' | 'url' | 'address';

export interface ExtractedEntity {
  type: EntityType;
  value: string;
  start: number;
  end: number;
}

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const PHONE_PATTERN = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
const URL_TRAILING_PUNCTUATION = /[.,;:!?)\]'"]+$/;

const ADDRESS_PATTERN = new RegExp(
  '\\b\\d{1,6}\\s+(?:[A-Za-z0-9.\'-]+\\s+){1,5}' +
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

export function lastPathSegment(source: string): string | null {
  if (!source) return null;

  const withoutQueryOrFragment = source.split(/[?#]/)[0];
  const segments = withoutQueryOrFragment.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const last = segments[segments.length - 1];
  try {
    return decodeURIComponent(last);
  } catch {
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
