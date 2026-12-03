import { SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSIONS, Permission } from '../../v1/permission/permission.list';

import {
  GRANT_ACTION_KEY,
  GRANT_EXCLUDE_KEY,
  GRANT_PUBLIC_KEY,
  GRANT_RESOURCE_KEY,
} from './grant.constants';
import { GrantGuard } from './grant.guard';

// The first segment of a permission (userIntegration). Generic so the
// conditional type distributes over every permission in the union.
type FirstSegment<P> = P extends `${infer R}.${string}` ? R : never;
export type GrantResource = FirstSegment<Permission>;

// The second segment of a permission (readMany)
type SecondSegment<P> = P extends `${string}.${infer Rest}`
  ? Rest extends `${infer A}.${string}`
    ? A
    : Rest
  : never;
export type GrantAction = SecondSegment<Permission>;

export interface GrantResourceOptions {
  // Methods that skip the grant check, such as logging in. Signing in is
  // separate: an excluded method that needs a login still needs one.
  exclude?: string[];
}

const permissions = new Set<string>(PERMISSIONS);

// On a controller: every route needs a grant for this resource, and a
// HasGrantAction naming the action, unless it is excluded. Mistakes fail at
// startup: an action that makes no permission, an excluded name that isn't a
// route, or a route with neither.
export function HasGrantResource(
  resource: GrantResource,
  options: GrantResourceOptions = {},
): ClassDecorator {
  const exclude = options.exclude ?? [];

  const validate: ClassDecorator = (target) => {
    const prototype = target.prototype;
    // Route handlers only (@Get, @Post, ...), not helper methods
    const methods = Object.getOwnPropertyNames(prototype).filter(
      (name) =>
        name !== 'constructor' &&
        typeof prototype[name] === 'function' &&
        Reflect.getMetadata(PATH_METADATA, prototype[name]) !== undefined,
    );

    for (const name of exclude) {
      if (!methods.includes(name)) {
        throw new Error(
          `${target.name}: excluded "${name}" is not a route of the controller`,
        );
      }
    }

    for (const name of methods) {
      const action = Reflect.getMetadata(GRANT_ACTION_KEY, prototype[name]);
      const excluded = exclude.includes(name);
      if (excluded && action) {
        throw new Error(
          `${target.name}.${name} is excluded but also has HasGrantAction`,
        );
      }
      if (!excluded && !action) {
        throw new Error(
          `${target.name}.${name} needs HasGrantAction or to be excluded`,
        );
      }
      if (action && !permissions.has(`${resource}.${action}`)) {
        throw new Error(
          `${target.name}.${name}: ${resource}.${action} is not a permission`,
        );
      }
    }
  };

  return applyDecorators(
    validate,
    SetMetadata(GRANT_RESOURCE_KEY, resource),
    SetMetadata(GRANT_EXCLUDE_KEY, exclude),
    UseGuards(GrantGuard),
  );
}

// On a controller method: the action it performs, checked together with the
// controller's resource (userIntegration + readMany).
export function HasGrantAction(action: GrantAction): MethodDecorator {
  return SetMetadata(GRANT_ACTION_KEY, action);
}

// On a controller that needs no grant at all, saying why. Every controller
// has either this or HasGrantResource (grant.coverage.spec.ts).
export function GrantPublic(reason: string): ClassDecorator {
  return SetMetadata(GRANT_PUBLIC_KEY, reason);
}
