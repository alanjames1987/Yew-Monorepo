import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { PATH_METADATA } from '@nestjs/common/constants';

import { GRANT_PUBLIC_KEY, GRANT_RESOURCE_KEY } from './grant.constants';

// Every controller either needs grants (HasGrantResource) or says why it
// doesn't (GrantPublic), so a new controller can't be quietly open
// (Trello jvDLQgTu).

const SRC = path.join(__dirname, '../..');

function controllerFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : controllerFiles(full);
    }
    return entry.name.endsWith('.controller.ts') ? [full] : [];
  });
}

describe('Grant coverage', () => {
  const controllers = controllerFiles(SRC).flatMap((file) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Object.values(require(file) as Record<string, unknown>)
      .filter(
        (value): value is new (...args: any[]) => unknown =>
          typeof value === 'function' &&
          Reflect.getMetadata(PATH_METADATA, value) !== undefined,
      )
      .map((controller) => ({
        file: path.relative(SRC, file),
        controller,
      })),
  );

  it('finds the controllers', () => {
    expect(controllers.length).toBeGreaterThan(30);
  });

  it.each(controllers.map((c) => [c.controller.name, c]))(
    '%s has HasGrantResource or GrantPublic',
    (_name, { controller }) => {
      const resource = Reflect.getMetadata(GRANT_RESOURCE_KEY, controller);
      const publicReason = Reflect.getMetadata(GRANT_PUBLIC_KEY, controller);
      expect(Boolean(resource) !== Boolean(publicReason)).toBe(true);
    },
  );
});
