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
  const open = source.indexOf('{', source.indexOf(')', start));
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
    const body = methodBody(fs.readFileSync(serviceFile(m), 'utf8'), m.method);
    expect(body).not.toBeNull();
    expect(body).toMatch(/\bsecure\(/);
  });

  it.each(table(writing))('%s calls assertWrite()', (_label, m) => {
    const body = methodBody(fs.readFileSync(serviceFile(m), 'utf8'), m.method);
    expect(body).not.toBeNull();
    expect(body).toMatch(/\bassertWrite\(/);
  });

  // Controllers and MCP tools are where users come in. A worker-only or
  // internal method called from one is a hole, whatever its recipe says.
  const entryPoints = [
    ...filesIn(path.join(__dirname, '../../src/v1'), '.controller.ts'),
    ...filesIn(path.join(__dirname, '../../src/mcp'), '.ts'),
  ];
  const restricted = methods.filter((m) => m.rule.system || m.rule.internal);

  it.each(table(restricted))(
    '%s is not called from a controller or MCP tool',
    (_label, m) => {
      const service = path.basename(serviceFile(m), '.service.ts');
      const callers = entryPoints.filter((file) => {
        const source = fs.readFileSync(file, 'utf8');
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
