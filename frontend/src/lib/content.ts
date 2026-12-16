/**
 * A synced item's `content`. Each integration stores its own fields; these
 * are the ones the pages show, when an integration sets them.
 */
export interface ContentFields {
  title?: string;
  source?: string;
  summary?: string;
  body?: string;
  [field: string]: unknown;
}
