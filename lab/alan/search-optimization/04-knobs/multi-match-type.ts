import * as fs from 'fs';
import * as path from 'path';
import { Knob } from './types';

const SEARCH_SERVICE_PATH = path.join(
  __dirname, '..', '..', '..', '..', 'backend', 'src', 'v1', 'search', 'search.service.ts',
);

// [\s\S]*? (not \s*) because a multi-line comment sits between
// `query: values.q,` and `fields: [` in the real file - a bare \s* only
// matches whitespace and silently fails to match across it.
const EXISTING_TYPE = /multi_match: \{\s*query: values\.q,[\s\S]*?type: '[\w_]+',/;
// Captures the exact newline+indentation immediately before `fields: [`
// (group 2) and reuses it verbatim for the inserted `type:` line, rather
// than hardcoding an indentation that doesn't match the surrounding code -
// a hardcoded one silently corrupted `fields: [`'s formatting on apply(),
// which then made revert() unable to restore the file exactly.
const NO_TYPE_YET = /(multi_match: \{\s*query: values\.q,[\s\S]*?)(\n\s*)(fields: \[)/;

/**
 * No `type` key exists in the current multi_match (implicit best_fields
 * default) - apply() inserts one on first use, later calls just swap the
 * value. Candidates per this session's live testing: cross_fields fixed
 * the Scott Axel ranking; best_fields is the current default/baseline;
 * most_fields untested live but a standard middle ground.
 */
export const multiMatchType: Knob<'best_fields' | 'most_fields' | 'cross_fields'> = {
  name: 'multi_match type',
  category: 'scoring',
  candidates: ['cross_fields', 'most_fields', 'best_fields'],

  async apply(value) {
    const source = fs.readFileSync(SEARCH_SERVICE_PATH, 'utf8');

    if (EXISTING_TYPE.test(source)) {
      const previousMatch = source.match(/type: '([\w_]+)',/);
      fs.writeFileSync(SEARCH_SERVICE_PATH, source.replace(/type: '[\w_]+',/, `type: '${value}',`));
      return previousMatch?.[1] ?? null;
    }

    // $2 (the captured newline+indent) goes on BOTH sides of the inserted
    // type line - without a newline before it, `type: '...',` would land
    // on the same source line as the preceding `//` comment and be
    // swallowed as dead comment text instead of becoming real code.
    fs.writeFileSync(SEARCH_SERVICE_PATH, source.replace(NO_TYPE_YET, `$1$2type: '${value}',$2$3`));
    return null; // null token means "remove exactly the inserted type line" on revert
  },

  async revert(revertToken: unknown) {
    const source = fs.readFileSync(SEARCH_SERVICE_PATH, 'utf8');
    if (revertToken === null) {
      // Removes only the inserted "\n<indent>type: '...',"; the following
      // "\n<indent>fields: [" (which was already there originally) is left
      // untouched, restoring the file exactly.
      fs.writeFileSync(SEARCH_SERVICE_PATH, source.replace(/\n\s*type: '[\w_]+',/, ''));
    } else {
      fs.writeFileSync(SEARCH_SERVICE_PATH, source.replace(/type: '[\w_]+',/, `type: '${revertToken}',`));
    }
  },
};
