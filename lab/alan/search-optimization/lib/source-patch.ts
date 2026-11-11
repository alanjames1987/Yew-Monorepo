import * as fs from 'fs';
import * as path from 'path';

const SEARCH_SERVICE_PATH = path.join(
  __dirname, '..', '..', '..', '..', 'backend', 'src', 'v1', 'search', 'search.service.ts',
);

/**
 * Knobs mutate search.service.ts directly via regex replace rather than a
 * config flag, matching how the existing constants (TEXT_ENGINE_WEIGHT,
 * IDENTITY_BOOST_DEFAULT, etc.) are already defined - a real code change
 * the backend process picks up on restart (or hot-reload under
 * `start:dev`), not a runtime toggle.
 */
export function patchSearchService(pattern: RegExp, replacement: string): string {
  const source = fs.readFileSync(SEARCH_SERVICE_PATH, 'utf8');
  const match = source.match(pattern);
  if (!match) throw new Error(`Pattern not found in search.service.ts: ${pattern}`);

  const previous = match[0];
  fs.writeFileSync(SEARCH_SERVICE_PATH, source.replace(pattern, replacement));
  return previous;
}

export function restoreSearchService(literalPrevious: string, pattern: RegExp): void {
  const source = fs.readFileSync(SEARCH_SERVICE_PATH, 'utf8');
  fs.writeFileSync(SEARCH_SERVICE_PATH, source.replace(pattern, literalPrevious));
}
