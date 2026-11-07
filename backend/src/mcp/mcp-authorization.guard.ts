import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

import { UserService } from '../v1/user/user.service';
import { OauthAccessTokenService } from '../v1/oauth-access-token/oauth-access-token.service';

import { PROTECTED_RESOURCE_METADATA_URL } from '../v1/oauth-flow/oauth-flow.constants';

// MCP-only, scoped specifically to McpHttpController - does NOT replace or
// modify the shared AuthorizationGuard used everywhere else (see
// plans/mcp-oauth-authorization.md's isolation requirement - this file
// deliberately re-implements AuthorizationGuard's few lines of
// session-cookie logic rather than importing it, since AuthorizationModule
// doesn't export the guard itself and modifying that shared file's exports
// for this would reach outside "just the new OAuth stuff and the MCP").
// Accepts EITHER an OAuth bearer token OR the existing session cookie, so
// both the pre-existing session-based MCP access and the new OAuth flow
// keep working side by side - this isn't a replacement, it's an
// additional accepted credential.
@Injectable()
export class McpAuthorizationGuard implements CanActivate {
  constructor(
    private readonly oauthAccessTokenService: OauthAccessTokenService,
    private readonly userService: UserService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    const authHeader: string | undefined = request.headers?.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : undefined;

    if (bearerToken) {
      const validation =
        await this.oauthAccessTokenService.validateOne(bearerToken);

      if (!validation) {
        this.unauthorized(response, 'invalid_token');
      }

      const user = await this.userService.readOne({
        user: 'system',
        id: validation!.userId,
      });

      request.user = user;
      return true;
    }

    // No bearer token presented - fall back to the existing session-cookie
    // auth (same check as AuthorizationGuard.canActivate, unmodified).
    if (!request.session?.userId) {
      this.unauthorized(response);
    }

    const user = await this.userService.readOne({
      user: 'system',
      id: request.session.userId,
    });

    request.user = user;
    return true;
  }

  // 401 + WWW-Authenticate, per the MCP authorization spec - this is how a
  // client discovers where to go authenticate at all. Always throws (never
  // returns), but typed to return `never` isn't worth the import just for
  // this guard.
  private unauthorized(response: any, error?: string): void {
    const challenge = error
      ? `Bearer error="${error}", resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`
      : `Bearer resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`;

    response.setHeader('WWW-Authenticate', challenge);
    throw new UnauthorizedException();
  }
}
