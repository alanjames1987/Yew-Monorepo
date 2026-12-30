import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

// schemas

import { UserService } from '../../v1/user/user.service';

import { ApiKeyAuthService } from '../../v1/api-key/api-key-auth.service';
import { GrantAuthService } from '../../v1/grant/grant-auth.service';
import { systemCaller } from '../permission/caller';
import { organizationScopeOf } from '../organization/organization-scope';

// Loading who a credential belongs to happens before there is a caller
const SIGNING_IN = systemCaller(
  'signing in: loading the user a session or token belongs to',
);

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly userService: UserService,
    private readonly apiKeyAuthService: ApiKeyAuthService,
    // From the @Global GrantAuthModule, like ApiKeyAuthService
    protected readonly grantAuthService: GrantAuthService,
    protected readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // Already signed in by an earlier guard (GrantGuard extends this one)
    if (request.user) {
      return true;
    }

    // API key auth (Authorization: Bearer <key>) - stateless, no session. A
    // presented bearer token is validated as an API key; if it is missing or
    // invalid we reject outright rather than silently falling through to the
    // session path, so a bad key never masquerades as an anonymous request.
    const authorization: string | undefined = request.headers?.authorization;
    if (authorization?.startsWith('Bearer ')) {
      const rawKey = authorization.slice('Bearer '.length).trim();
      if (!rawKey) {
        return false;
      }

      const apiKey = await this.apiKeyAuthService.resolve(rawKey);
      if (!apiKey) {
        return false;
      }

      request.user = await this.userService.readOne({
        caller: SIGNING_IN,
        id: apiKey.userId,
      });
      // A key only ever works in the organization it was made in
      request.caller = await this.grantAuthService.readCaller(apiKey.userId, {
        scope: organizationScopeOf(this.reflector, context),
        requested: request.organizationId,
        bound: apiKey.organizationId,
      });

      return true;
    }

    if (!request.session) {
      return false;
    }

    if (!request.session.userId) {
      return false;
    }

    const user = await this.userService.readOne({
      caller: SIGNING_IN,
      id: request.session.userId,
    });

    request.user = user;
    // Who services act for: every query they run is narrowed to what this
    // caller's grants reach (Trello RF4uCiqn), in the organization the
    // request runs in (Trello ejNdM3Ei)
    request.caller = await this.grantAuthService.readCaller(user.id, {
      scope: organizationScopeOf(this.reflector, context),
      requested: request.organizationId,
    });

    return true;
  }
}
