import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';

// schemas

import { UserService } from '../../v1/user/user.service';

import { ApiKeyAuthService } from '../../v1/api-key/api-key-auth.service';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly userService: UserService,
    private readonly apiKeyAuthService: ApiKeyAuthService,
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
        user: 'system',
        id: userId,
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
      user: 'system',
      id: request.session.userId,
    });

    request.user = user;

    return true;
  }
}
