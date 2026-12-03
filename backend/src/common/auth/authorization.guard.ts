import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';

// schemas

import { UserService } from '../../v1/user/user.service';

import { ApiKeyAuthService } from '../../v1/api-key/api-key-auth.service';
import { GrantAuthService } from '../../v1/grant/grant-auth.service';
import { systemCaller } from '../permission/caller';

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

      const userId = await this.apiKeyAuthService.resolveUserId(rawKey);
      if (!userId) {
        return false;
      }

      request.user = await this.userService.readOne({
        caller: SIGNING_IN,
        id: userId,
      });
      request.caller = await this.grantAuthService.readCaller(userId);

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
    // caller's grants reach (Trello RF4uCiqn)
    request.caller = await this.grantAuthService.readCaller(user.id);

    return true;
  }
}
