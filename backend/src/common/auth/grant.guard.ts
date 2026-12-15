import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { UserService } from '../../v1/user/user.service';
import { ApiKeyAuthService } from '../../v1/api-key/api-key-auth.service';
import { GrantAuthService } from '../../v1/grant/grant-auth.service';

import { permissionsOf } from '../permission/caller';

import { AuthorizationGuard } from './authorization.guard';
import {
  GRANT_ACTION_KEY,
  GRANT_EXCLUDE_KEY,
  GRANT_RESOURCE_KEY,
} from './grant.constants';

// Checks the grants named by HasGrantResource and HasGrantAction (Trello
// jvDLQgTu). All of the user's grants count, in any organization;
// which records they reach is decided by the services.
//
// It signs the request in itself (extending AuthorizationGuard) rather than
// relying on guard order, since some controllers put AuthorizationGuard on
// each method and those run after this class-level guard.
@Injectable()
export class GrantGuard extends AuthorizationGuard {
  constructor(
    userService: UserService,
    apiKeyAuthService: ApiKeyAuthService,
    grantAuthService: GrantAuthService,
    private readonly reflector: Reflector,
  ) {
    super(userService, apiKeyAuthService, grantAuthService);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const controller = context.getClass();
    const handler = context.getHandler();

    const resource: string | undefined = this.reflector.get(
      GRANT_RESOURCE_KEY,
      controller,
    );
    if (!resource) {
      return true;
    }

    const exclude: string[] =
      this.reflector.get(GRANT_EXCLUDE_KEY, controller) ?? [];
    if (exclude.includes(handler.name)) {
      return true;
    }

    if (!(await super.canActivate(context))) {
      return false;
    }

    const request = context.switchToHttp().getRequest();
    // Loaded once per request: from the caller signing in just attached
    request.grants ??= request.caller
      ? permissionsOf(request.caller)
      : await this.grantAuthService.readPermissionsForUser(request.user.id);
    const grants: string[] = request.grants;

    if (!hasGrantResource(grants, resource)) {
      throw new ForbiddenException(`Missing a grant for ${resource}`);
    }

    const action: string | undefined = this.reflector.get(
      GRANT_ACTION_KEY,
      handler,
    );
    // HasGrantResource refuses to start without an action on every method
    // that isn't excluded, so a missing one here is refused too
    if (!action || !hasGrantAction(grants, resource, action)) {
      throw new ForbiddenException(
        `Missing the grant ${resource}.${action ?? handler.name}`,
      );
    }

    return true;
  }
}

// `*`, or any permission on the resource
export function hasGrantResource(grants: string[], resource: string): boolean {
  return grants.some(
    (grant) => grant === '*' || grant.split('.')[0] === resource,
  );
}

// `*`, or a permission whose first two segments are resource.action
// (userIntegration.readMany.others counts as userIntegration.readMany)
export function hasGrantAction(
  grants: string[],
  resource: string,
  action: string,
): boolean {
  return grants.some((grant) => {
    if (grant === '*') {
      return true;
    }
    const [grantResource, grantAction] = grant.split('.');
    return grantResource === resource && grantAction === action;
  });
}
