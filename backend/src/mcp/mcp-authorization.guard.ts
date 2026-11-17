import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserService } from '../v1/user/user.service';
import { OauthAccessTokenService } from '../v1/oauth-access-token/oauth-access-token.service';

import { ApiKeyEntity } from '../v1/api-key/entities/api-key.entity';
import { hashApiKey } from '../v1/api-key/api-key.hash';

import { PROTECTED_RESOURCE_METADATA_URL } from '../v1/oauth-flow/oauth-flow.constants';

import { CustomLoggerService } from '../common/logger/logger.service';

import { mcpLogs } from './mcp.log';

const MCP_REQUEST_ID_PREFIX = 'mcp-';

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
//
// Also owns MCP usage auditing (see Trello ticket P0TD4kkc): this guard
// runs before ContextInterceptor (Middleware -> Guards -> Interceptors),
// so re-tagging request.requestId here is what ContextInterceptor then
// captures into AsyncLocalStorage for the rest of the request - every
// downstream service log already includes requestId via ContextService,
// so tagging it once here is enough to mark the whole request as
// MCP-sourced in every log line it produces, without touching any
// service. The "which tool, with what args" half of the audit trail is
// logged directly here too, since that's MCP-specific information no
// domain service has any reason to know about.
@Injectable()
export class McpAuthorizationGuard implements CanActivate {
  constructor(
    private readonly oauthAccessTokenService: OauthAccessTokenService,
    private readonly userService: UserService,
    @InjectRepository(ApiKeyEntity)
    private readonly apiKeyRepository: Repository<ApiKeyEntity>,
    private readonly logger: CustomLoggerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    request.requestId = `${MCP_REQUEST_ID_PREFIX}${request.requestId}`;

    const authHeader: string | undefined = request.headers?.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : undefined;

    if (bearerToken) {
      // A bearer token can be either an OAuth access token (the MCP OAuth flow)
      // or a long-lived API key (Trello TcetCGoM). Try OAuth first, then fall
      // back to an API-key lookup, so the agent can call back in with whichever
      // credential started the run.
      const validation =
        await this.oauthAccessTokenService.validateOne(bearerToken);

      const userId =
        validation?.userId ?? (await this.resolveApiKeyUserId(bearerToken));

      if (!userId) {
        this.unauthorized(request, response, 'invalid_token');
      }

      const user = await this.userService.readOne({
        user: 'system',
        id: userId!,
      });

      request.user = user;
      this.logMcpRequest(request, user.id);
      return true;
    }

    // No bearer token presented - fall back to the existing session-cookie
    // auth (same check as AuthorizationGuard.canActivate, unmodified).
    if (!request.session?.userId) {
      this.unauthorized(request, response);
    }

    const user = await this.userService.readOne({
      user: 'system',
      id: request.session.userId,
    });

    request.user = user;
    this.logMcpRequest(request, user.id);
    return true;
  }

  // Resolves a raw API key to its owning userId via the indexed SHA-256 digest,
  // or null if no live key matches (soft-deleted keys are excluded
  // automatically). Shares hashApiKey with AuthorizationGuard so both sides
  // hash identically.
  private async resolveApiKeyUserId(rawKey: string): Promise<string | null> {
    const apiKey = await this.apiKeyRepository.findOne({
      where: { keyHash: hashApiKey(rawKey) },
    });
    return apiKey?.userId ?? null;
  }

  // Logs one audit line per authenticated MCP request: which user, which
  // JSON-RPC method, and - for an actual tool invocation - which tool with
  // what arguments. GET/DELETE (stream-open/session-terminate) and
  // non-tool-call POSTs (initialize, tools/list, ping) have no tool name,
  // so that field is just omitted rather than forced.
  private logMcpRequest(request: any, userId: string): void {
    const body = request.method === 'POST' ? request.body : undefined;
    const rpcMethod: string | undefined = body?.method;
    const isToolCall = rpcMethod === 'tools/call';
    const toolName: string | undefined = isToolCall
      ? body?.params?.name
      : undefined;
    const toolArguments: unknown = isToolCall
      ? body?.params?.arguments
      : undefined;

    this.logger.logWithContext(
      mcpLogs.requestAuthenticated.replace({
        httpMethod: request.method,
        rpcMethod: rpcMethod ?? '(none)',
        toolName: toolName ?? '(none)',
      }),
      {
        module: 'McpAuthorizationGuard',
        method: 'canActivate',
        requestId: request.requestId,
        userId,
        toolName,
        toolArguments,
      },
    );
  }

  // 401 + WWW-Authenticate, per the MCP authorization spec - this is how a
  // client discovers where to go authenticate at all. Always throws (never
  // returns), but typed to return `never` isn't worth the import just for
  // this guard.
  private unauthorized(request: any, response: any, error?: string): void {
    const challenge = error
      ? `Bearer error="${error}", resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`
      : `Bearer resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`;

    response.setHeader('WWW-Authenticate', challenge);

    this.logger.warnWithContext(
      mcpLogs.requestRejected.replace({
        reason: error ?? 'missing_credentials',
      }),
      {
        module: 'McpAuthorizationGuard',
        method: 'canActivate',
        requestId: request.requestId,
      },
    );

    throw new UnauthorizedException();
  }
}
