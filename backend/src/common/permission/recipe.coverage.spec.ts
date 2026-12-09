import * as fs from 'fs';
import * as path from 'path';

import { MethodRule, Recipe } from './recipe';

// Every service that acts for a caller has a permission recipe next to it
// (Trello RF4uCiqn). The
// recipe's type already requires an entry for every public method; this
// makes sure no service is missing its recipe file altogether, and that
// references point at real methods of real recipes.

const V1 = path.join(__dirname, '../../v1');

function files(directory: string, suffix: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return files(full, suffix);
    }
    return entry.name.endsWith(suffix) ? [full] : [];
  });
}

function recipesIn(file: string): Recipe<any, any>[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return Object.values(require(file) as Record<string, unknown>).filter(
    (value): value is Recipe<any, any> =>
      typeof value === 'object' && value !== null && 'methods' in value,
  );
}

describe('Permission recipes', () => {
  // A service that acts for a caller has a recipe. One that never takes a
  // caller (login, the integration catalog, workers) has nothing to say.
  const services = files(V1, '.service.ts').filter((file) =>
    /\bCaller\b/.test(fs.readFileSync(file, 'utf8')),
  );

  it.each(services.map((file) => [path.relative(V1, file)]))(
    '%s has a recipe',
    (relative) => {
      const recipeFile = path
        .join(V1, relative)
        .replace(/\.service\.ts$/, '.permission.ts');
      expect(fs.existsSync(recipeFile)).toBe(true);
      expect(recipesIn(recipeFile)).toHaveLength(1);
    },
  );

  it('references point at real methods of real recipes', () => {
    for (const file of files(V1, '.permission.ts')) {
      for (const recipe of recipesIn(file)) {
        const methods = recipe.methods as Record<string, MethodRule<unknown>>;
        for (const [method, rule] of Object.entries(methods)) {
          for (const [key, reference] of Object.entries(
            rule.references ?? {},
          )) {
            const target = reference.recipe();
            expect({
              where: `${path.relative(V1, file)} ${method}.${key}`,
              found: reference.method in target.methods,
            }).toEqual(expect.objectContaining({ found: true }));
          }
        }
      }
    }
  });

  it('gives every method exactly one kind of rule', () => {
    const kinds = ['rows', 'all', 'own', 'internal', 'system', 'open'];
    for (const file of files(V1, '.permission.ts')) {
      for (const recipe of recipesIn(file)) {
        const methods = recipe.methods as Record<string, MethodRule<unknown>>;
        for (const [method, rule] of Object.entries(methods)) {
          const present = kinds.filter((kind) => kind in rule);
          const writes = 'values' in rule || 'references' in rule;
          expect({
            where: `${path.relative(V1, file)} ${method}`,
            count: present.length + (writes ? 1 : 0),
          }).toEqual(expect.objectContaining({ count: 1 }));
        }
      }
    }
  });
});
