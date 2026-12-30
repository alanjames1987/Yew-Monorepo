import * as fs from 'fs';
import * as path from 'path';

import { RecipeMethod, allMethods } from './world';

// Recipes only protect anything if services use them (Trello RF4uCiqn).
// This reads the service source: every method whose rule narrows a query
// must call secure(), and every create with owner or reference checks must
// call assertWrite(). It also checks that no controller or MCP tool calls a
// method meant only for workers or other services.

const methods = allMethods();

// The body of a method in a service file, by brace matching
function methodBody(source: string, method: string): string | null {
  const start = source.search(
    new RegExp(`\\n\\s+(public\\s+|private\\s+)?(async\\s+)?${method}\\s*[(<]`),
  );
  if (start < 0) {
    return null;
  }
  // Past the parameter list, matching parentheses since parameters can hold
  // their own
  let close = source.indexOf('(', start);
  for (let parens = 0; close < source.length; close += 1) {
    if (source[close] === '(') parens += 1;
    if (source[close] === ')') parens -= 1;
    if (parens === 0) break;
  }
  // The body's brace: the first { outside the return type's own <...> and
  // {...}, e.g. Promise<{ total: number }>
  let open = -1;
  for (let i = close + 1, angles = 0, braces = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '<') angles += 1;
    if (char === '>' && source[i - 1] !== '=') angles -= 1;
    if (char === '}') braces -= 1;
    if (char === '{') {
      if (angles === 0 && braces === 0) {
        open = i;
        break;
      }
      braces += 1;
    }
  }
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) {
      return source.slice(open, i + 1);
    }
  }
  return null;
}

// The method's body plus every same-file helper it calls (this.helper(...)),
// so a readOne that looks its row up through a private findOwned() counts
function reachableBody(
  source: string,
  method: string,
  seen = new Set<string>(),
): string {
  if (seen.has(method)) {
    return '';
  }
  seen.add(method);
  const body = methodBody(source, method) ?? '';
  const helpers = [...body.matchAll(/\bthis\.(\w+)\(/g)].map(
    (match) => match[1],
  );
  return [
    body,
    ...helpers.map((helper) => reachableBody(source, helper, seen)),
  ].join('\n');
}

// Entry points allowed to call a worker-only or internal method, and why.
// Each is a deliberate hole: review this list.
const EXEMPT: Record<string, Record<string, string>> = {
  'internal-worker.controller.ts': {
    '*': 'behind the worker token, not a user session: workers act for the system',
  },
  'oauth-flow.controller.ts': {
    issueOne:
      'the OAuth protocol (authorization code + PKCE) proves who the token is for',
    createOne:
      'records the consent the signed-in user just gave, for themselves',
    readOneForUserClientAndOrganization:
      "looks up the signed-in user's own consent, to reuse it",
    isMember:
      'checks the signed-in user is in the organization they picked on consent',
  },
  'user-integration-resync.controller.ts': {
    readOnePolling:
      'only after a secure()d readOne of the same row with the same caller',
  },
  'search.controller.ts': {
    summarize:
      'takes the caller; every read it makes goes through a secured service',
    run: 'takes the caller; every read it makes goes through a secured service',
  },
};

const serviceFile = (m: RecipeMethod) =>
  m.file.replace(/\.permission\.ts$/, '.service.ts');

const table = (list: RecipeMethod[]) =>
  list.map((m) => [m.label, m] as [string, RecipeMethod]);

describe('Permission enforcement', () => {
  const narrowing = methods.filter(
    (m) => m.rule.rows || m.rule.own || m.rule.all,
  );
  const writing = methods.filter(
    (m) =>
      (m.rule.values && Object.keys(m.rule.values).length) ||
      (m.rule.references && Object.keys(m.rule.references).length),
  );

  it.each(table(narrowing))('%s calls secure()', (_label, m) => {
    const source = fs.readFileSync(serviceFile(m), 'utf8');
    expect(methodBody(source, m.method)).not.toBeNull();
    // reachableUserIds() and reachableUserIntegrationIds() are secure() for OpenSearch, which has no SQL. A
    // create under an `own` rule has no row to find: assertWrite() checks it.
    const pattern = m.rule.own
      ? /\b(secure|assertWrite)\(/
      : /\b(secure|reachableUser(?:Integration)?Ids)\(/;
    expect(reachableBody(source, m.method)).toMatch(pattern);
  });

  it.each(table(writing))('%s calls assertWrite()', (_label, m) => {
    const body = methodBody(fs.readFileSync(serviceFile(m), 'utf8'), m.method);
    expect(body).not.toBeNull();
    expect(body).toMatch(/\bassertWrite\(/);
  });

  // Controllers and MCP tools are where users come in. A worker-only or
  // internal method called from one is a hole, whatever its recipe says.
  // Guards are left out: they are what loads the caller in the first place.
  const entryPoints = [
    ...filesIn(path.join(__dirname, '../../src/v1'), '.controller.ts'),
    ...filesIn(path.join(__dirname, '../../src/mcp'), '.ts'),
  ].filter((file) => !file.endsWith('.guard.ts'));
  const restricted = methods.filter((m) => m.rule.system || m.rule.internal);

  it.each(table(restricted))(
    '%s is not called from a controller or MCP tool',
    (_label, m) => {
      const service = path.basename(serviceFile(m), '.service.ts');
      const callers = entryPoints.filter((file) => {
        const source = fs.readFileSync(file, 'utf8');
        const exempt = EXEMPT[path.basename(file)] ?? {};
        if (exempt['*'] || exempt[m.method]) {
          return false;
        }
        // Only files that use this service, calling this method
        return (
          source.includes(`${service}.service`) &&
          new RegExp(`\\.${m.method}\\(`).test(source)
        );
      });
      expect(callers.map((file) => path.relative(process.cwd(), file))).toEqual(
        [],
      );
    },
  );
});

function filesIn(directory: string, suffix: string): string[] {
  if (!fs.existsSync(directory)) {
    return [];
  }
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return filesIn(full, suffix);
    }
    return entry.name.endsWith(suffix) ? [full] : [];
  });
}
