import { createHash } from 'crypto';

import { Body, Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import { Response } from 'express';

import { BaseRequest } from '../../common/dto/requests';

import { UserSessionService } from '../user-session/user-session.service';
import { InvalidCredentialsError } from '../user-session/user-session.error';

import {
  OauthClientService,
  type OauthClient,
} from '../oauth-client/oauth-client.service';
import { OauthConsentService } from '../oauth-consent/oauth-consent.service';
import { OauthAccessTokenService } from '../oauth-access-token/oauth-access-token.service';
import { OauthRefreshTokenService } from '../oauth-refresh-token/oauth-refresh-token.service';
import { OauthRefreshTokenInvalidError } from '../oauth-refresh-token/oauth-refresh-token.error';

import { OauthCodeService } from './oauth-code.service';
import { OauthFlowInvalidRequestError } from './oauth-flow.error';
import { escapeHtml } from './html';
import {
  MCP_CANONICAL_RESOURCE_URI,
  OAUTH_ISSUER,
  PROTECTED_RESOURCE_METADATA_URL,
} from './oauth-flow.constants';
import { FRONTEND_URL } from '../../common/config/secrets';
import { GrantPublic } from '../../common/auth/grant.decorator';

// All of the actual OAuth protocol surface - see
// plans/mcp-oauth-authorization.md. Unversioned (no /v1/ prefix - OAuth
// well-known URIs are fixed by spec) and deliberately NOT wrapped by the
// global ResponseInterceptor: handlers build their own exact response body
// and return it via JSON.stringify(), reusing the same raw-string
// passthrough the interceptor already has for /metrics, rather than
// letting it splice requestId/duration/timestamp into a spec-defined
// shape.
@GrantPublic('The OAuth login flow runs before a login exists')
@Controller()
export class OauthFlowController {
  constructor(
    private readonly oauthClientService: OauthClientService,
    private readonly oauthConsentService: OauthConsentService,
    private readonly oauthAccessTokenService: OauthAccessTokenService,
    private readonly oauthRefreshTokenService: OauthRefreshTokenService,
    private readonly oauthCodeService: OauthCodeService,
    private readonly userSessionService: UserSessionService,
  ) {}

  @Get('.well-known/oauth-protected-resource')
  protectedResourceMetadata(): string {
    return JSON.stringify({
      resource: MCP_CANONICAL_RESOURCE_URI,
      authorization_servers: [OAUTH_ISSUER],
    });
  }

  @Get('.well-known/oauth-authorization-server')
  authorizationServerMetadata(): string {
    return JSON.stringify({
      issuer: OAUTH_ISSUER,
      authorization_endpoint: `${OAUTH_ISSUER}/oauth/authorize`,
      token_endpoint: `${OAUTH_ISSUER}/oauth/token`,
      registration_endpoint: `${OAUTH_ISSUER}/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    });
  }

  // Dynamic Client Registration (RFC 7591). Unauthenticated by design - a
  // brand-new harness has no prior relationship with us yet, so it can't
  // authenticate to register. See plan doc's "no rate limiting yet"
  // decision.
  @Post('register')
  async register(
    @Body()
    body: {
      redirect_uris?: string[];
      client_name?: string;
    },
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    if (!body.redirect_uris || body.redirect_uris.length === 0) {
      // RFC 7591 3.2.2 - registration errors are 400, not Nest's default
      // 201 for POST.
      res.status(400);
      return JSON.stringify({
        error: 'invalid_client_metadata',
        error_description: 'redirect_uris is required',
      });
    }

    const client = await this.oauthClientService.registerOne({
      clientName: body.client_name,
      redirectUris: body.redirect_uris,
    });

    // RFC 7591 3.2.1 - 201 Created on success. Matches Nest's own default
    // for POST, but set explicitly since the error branch above now sets
    // its own status on the same response.
    res.status(201);
    return JSON.stringify({
      client_id: client.clientId,
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      // Static for this server - no longer stored per-client. Must stay in
      // sync with the authorize/token endpoints and the .well-known metadata
      // above, all of which assume exactly these values.
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  }

  @Get('oauth/authorize')
  async authorize(
    @Req() req: BaseRequest,
    @Query()
    query: {
      client_id?: string;
      redirect_uri?: string;
      response_type?: string;
      state?: string;
      code_challenge?: string;
      code_challenge_method?: string;
      resource?: string;
    },
    @Res() res: Response,
  ): Promise<void> {
    let client: OauthClient;
    try {
      client = await this.validateAuthorizeRequest(query);
    } catch (error) {
      if (error instanceof OauthFlowInvalidRequestError) {
        res
          .status(400)
          .send(`<!doctype html><p>${escapeHtml(error.message)}</p>`);
        return;
      }
      throw error;
    }

    if (!req.session?.userId) {
      res.status(200).send(this.renderLoginPage(req.url, null));
      return;
    }

    // Always to the consent screen (Trello ejNdM3Ei): connecting an app
    // means picking the organization it works in, so even an app approved
    // before is asked again, since this time may be for another
    // organization. Rendered on the frontend (see Trello card 3JpaUeMf) - the
    // backend only validates and hands off via redirect. buildRedirectUrl
    // embeds these params inside the #/oauth-approve hash itself (see its
    // own comment) so the SPA router sees a normal #/route?query shape.
    res.redirect(
      302,
      this.buildRedirectUrl(`${FRONTEND_URL}/#/oauth-approve`, {
        client_id: query.client_id,
        redirect_uri: query.redirect_uri,
        state: query.state,
        code_challenge: query.code_challenge,
        code_challenge_method: query.code_challenge_method,
        resource: query.resource,
      }),
    );
  }

  // Display-only lookup for the frontend consent screen (oauth-approve.svelte)
  // - it only ever has the public client_id from the authorize redirect's
  // query string, not the client's internal db id that the authenticated
  // GET /v1/oauth-client/:id expects. Unauthenticated by design, same as
  // POST /register: a client_id/name pair isn't sensitive (the client
  // itself already handed its own name to us at registration time), and
  // the actual consent grant still requires a real session - this only
  // answers "whose name do I show on the approve screen."
  @Get('oauth/client-info')
  async clientInfo(
    @Query('client_id') clientId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.setHeader('Content-Type', 'application/json');

    if (!clientId) {
      res.status(400);
      return JSON.stringify({ error: 'client_id is required' });
    }

    const client = await this.oauthClientService.readOneByClientId(clientId);
    if (!client) {
      res.status(404);
      return JSON.stringify({ error: 'Unknown client_id' });
    }

    return JSON.stringify({
      client_id: client.clientId,
      client_name: client.clientName,
    });
  }

  // Backend-only login form, not the Svelte frontend - see plan doc. Reuses
  // UserSessionService (the same verification UserSessionController's own
  // POST /v1/user-session uses) rather than reimplementing it.
  @Post('oauth/login')
  async login(
    @Req() req: BaseRequest,
    @Body() body: { email?: string; password?: string; return_to?: string },
    @Res() res: Response,
  ): Promise<void> {
    const returnTo = body.return_to || '';

    try {
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      const session = await this.userSessionService.createOne({
        email: body.email || '',
        password: body.password || '',
        sessionId: req.session.id,
        ipAddress: req.ip || req.connection?.remoteAddress,
        userAgent: req.get('user-agent'),
        expiresAt,
      });

      req.session.userId = session.userId;

      res.redirect(302, `/oauth/authorize?${returnTo}`);
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        res
          .status(401)
          .send(
            this.renderLoginPage(
              `/oauth/authorize?${returnTo}`,
              returnTo,
              true,
            ),
          );
        return;
      }
      throw error;
    }
  }

  // JSON API now (see Trello card 3JpaUeMf) - oauth-approve.svelte calls
  // this via authenticatedFetch and does the final navigation itself with
  // the returned redirectUrl, rather than this being a plain HTML form
  // POST that 302s directly. The actual consent/code-issuance logic below
  // is unchanged from the old form-POST handler.
  @Post('oauth/consent')
  async consent(
    @Req() req: BaseRequest,
    @Body()
    body: {
      approve?: boolean;
      client_id?: string;
      redirect_uri?: string;
      state?: string;
      code_challenge?: string;
      code_challenge_method?: string;
      resource?: string;
      // The organization the app is connected to: its tokens only ever
      // work there (Trello ejNdM3Ei)
      organizationId?: string;
    },
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.setHeader('Content-Type', 'application/json');
    // Nest defaults POST to 201; this isn't creating a top-level resource
    // in the REST sense, it's an action - 200 on success, matching the
    // same override /oauth/token already does for the same reason.
    res.status(200);

    if (!req.session?.userId) {
      res.status(401);
      return JSON.stringify({ error: 'not_authenticated' });
    }

    let client: OauthClient;
    try {
      client = await this.validateAuthorizeRequest(body);
    } catch (error) {
      if (error instanceof OauthFlowInvalidRequestError) {
        res.status(400);
        return JSON.stringify({ error: error.message });
      }
      throw error;
    }

    if (body.approve !== true) {
      const redirectUrl = this.buildRedirectUrl(body.redirect_uri!, {
        error: 'access_denied',
        state: body.state,
      });
      return JSON.stringify({ redirectUrl });
    }

    if (
      !body.organizationId ||
      !(await this.oauthConsentService.isMember(
        req.session.userId,
        body.organizationId,
      ))
    ) {
      res.status(403);
      return JSON.stringify({ error: 'organization.not_member' });
    }

    // One consent per app and organization: approving again reuses it
    const consent =
      (await this.oauthConsentService.readOneForUserClientAndOrganization(
        req.session.userId,
        client.id,
        body.organizationId,
      )) ??
      (await this.oauthConsentService.createOne({
        userId: req.session.userId,
        oauthClientId: client.id,
        organizationId: body.organizationId,
      }));

    const code = await this.oauthCodeService.issueOne({
      oauthClientId: client.id,
      userId: req.session.userId,
      oauthConsentId: consent.id,
      redirectUri: body.redirect_uri!,
      codeChallenge: body.code_challenge!,
      codeChallengeMethod: body.code_challenge_method!,
      resource: body.resource!,
    });

    const redirectUrl = this.buildRedirectUrl(body.redirect_uri!, {
      code,
      state: body.state,
    });
    return JSON.stringify({ redirectUrl });
  }

  @Post('oauth/token')
  async token(
    @Body()
    body: {
      grant_type?: string;
      code?: string;
      redirect_uri?: string;
      client_id?: string;
      code_verifier?: string;
      resource?: string;
      refresh_token?: string;
    },
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    // RFC 6749 5.1 - 200 on success, not Nest's default 201 for POST. The
    // error branches below (and inside the two private handlers) override
    // this to 400 per 5.2.
    res.status(200);

    if (body.grant_type === 'authorization_code') {
      return this.tokenFromAuthorizationCode(body, res);
    }

    if (body.grant_type === 'refresh_token') {
      return this.tokenFromRefreshToken(body, res);
    }

    res.status(400);
    return JSON.stringify({ error: 'unsupported_grant_type' });
  }

  private async tokenFromAuthorizationCode(
    body: {
      code?: string;
      redirect_uri?: string;
      client_id?: string;
      code_verifier?: string;
      resource?: string;
    },
    res: Response,
  ): Promise<string> {
    if (!body.code || !body.code_verifier || !body.client_id) {
      res.status(400);
      return JSON.stringify({ error: 'invalid_request' });
    }

    const payload = await this.oauthCodeService.redeemOne(body.code);
    if (!payload) {
      res.status(400);
      return JSON.stringify({ error: 'invalid_grant' });
    }

    const client = await this.oauthClientService.readOneByClientId(
      body.client_id,
    );

    if (
      !client ||
      client.id !== payload.oauthClientId ||
      body.redirect_uri !== payload.redirectUri ||
      body.resource !== payload.resource
    ) {
      res.status(400);
      return JSON.stringify({ error: 'invalid_grant' });
    }

    const expectedChallenge = createHash('sha256')
      .update(body.code_verifier)
      .digest('base64url');

    if (expectedChallenge !== payload.codeChallenge) {
      res.status(400);
      return JSON.stringify({ error: 'invalid_grant' });
    }

    const { token: accessToken, accessToken: accessTokenRecord } =
      await this.oauthAccessTokenService.issueOne({
        oauthClientId: payload.oauthClientId,
        userId: payload.userId,
        oauthConsentId: payload.oauthConsentId,
      });

    const { token: refreshToken } =
      await this.oauthRefreshTokenService.issueOne({
        oauthClientId: payload.oauthClientId,
        userId: payload.userId,
        oauthConsentId: payload.oauthConsentId,
        accessTokenId: accessTokenRecord.id,
      });

    return JSON.stringify({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: Math.floor(
        (accessTokenRecord.expiresAt.getTime() - Date.now()) / 1000,
      ),
      refresh_token: refreshToken,
    });
  }

  private async tokenFromRefreshToken(
    body: { refresh_token?: string; resource?: string },
    res: Response,
  ): Promise<string> {
    if (!body.refresh_token) {
      res.status(400);
      return JSON.stringify({ error: 'invalid_request' });
    }

    if (body.resource !== MCP_CANONICAL_RESOURCE_URI) {
      res.status(400);
      return JSON.stringify({ error: 'invalid_target' });
    }

    try {
      const rotated = await this.oauthRefreshTokenService.rotateOne(
        body.refresh_token,
      );

      return JSON.stringify({
        access_token: rotated.accessToken,
        token_type: 'Bearer',
        expires_in: Math.floor(
          (rotated.accessTokenRecord.expiresAt.getTime() - Date.now()) / 1000,
        ),
        refresh_token: rotated.refreshToken,
      });
    } catch (error) {
      if (error instanceof OauthRefreshTokenInvalidError) {
        res.status(400);
        return JSON.stringify({ error: 'invalid_grant' });
      }
      throw error;
    }
  }

  private async validateAuthorizeRequest(query: {
    client_id?: string;
    redirect_uri?: string;
    response_type?: string;
    code_challenge?: string;
    code_challenge_method?: string;
    resource?: string;
  }): Promise<OauthClient> {
    if (!query.client_id) {
      throw new OauthFlowInvalidRequestError('client_id is required');
    }

    const client = await this.oauthClientService.readOneByClientId(
      query.client_id,
    );
    if (!client) {
      throw new OauthFlowInvalidRequestError('Unknown client_id');
    }

    if (
      !query.redirect_uri ||
      !client.redirectUris.includes(query.redirect_uri)
    ) {
      throw new OauthFlowInvalidRequestError(
        'redirect_uri is not registered for this client',
      );
    }

    if (query.response_type && query.response_type !== 'code') {
      throw new OauthFlowInvalidRequestError(
        'Only response_type=code is supported',
      );
    }

    if (!query.code_challenge || query.code_challenge_method !== 'S256') {
      throw new OauthFlowInvalidRequestError('PKCE (S256) is required');
    }

    if (query.resource !== MCP_CANONICAL_RESOURCE_URI) {
      throw new OauthFlowInvalidRequestError(
        `resource must be ${MCP_CANONICAL_RESOURCE_URI}`,
      );
    }

    return client;
  }

  // Builds redirectUri + params. When redirectUri already has a hash
  // fragment (true for every frontend-route redirect_uri we hand out
  // ourselves, e.g. "https://app.canknowpy.com/#/oauth-register" or our own
  // "#/oauth-approve"), the params are merged into that hash's own query
  // string (#/route?params) rather than placed ahead of the hash
  // (?params#/route). svelte-spa-router only avoids a full page reload
  // between routes when the URL *before* the hash is unchanged, and every
  // other route has no pre-hash query - putting state there broke
  // client-side navigation (Trello kH4G2s62, same root cause already fixed
  // for the search page in commit c42bcbb7). Hash-less redirect_uris (a
  // real third-party OAuth client's own callback) are unaffected: the code
  // still lands as an ordinary query param per the OAuth spec. Used both
  // for real HTTP redirects (redirectWithCode below) and for the JSON
  // redirectUrl this controller's consent() handler returns instead of
  // redirecting itself.
  private buildRedirectUrl(
    redirectUri: string,
    params: Record<string, string | undefined>,
  ): string {
    const url = new URL(redirectUri);
    const entries = Object.entries(params).filter(([, value]) => value);

    if (url.hash) {
      const [hashPath, hashQuery] = url.hash.slice(1).split('?');
      const hashParams = new URLSearchParams(hashQuery ?? '');
      for (const [key, value] of entries) {
        hashParams.set(key, value!);
      }
      const queryString = hashParams.toString();
      url.hash = queryString ? `${hashPath}?${queryString}` : hashPath;
    } else {
      for (const [key, value] of entries) {
        url.searchParams.set(key, value!);
      }
    }

    return url.toString();
  }

  private redirectWithCode(
    res: Response,
    redirectUri: string,
    code: string,
    state?: string,
  ): void {
    res.redirect(302, this.buildRedirectUrl(redirectUri, { code, state }));
  }

  // Plain, unstyled, backend-rendered - not the Svelte frontend, not meant
  // to be polished. See plan doc.
  private renderLoginPage(
    returnToUrl: string,
    returnToQuery: string | null,
    failed = false,
  ): string {
    const query = returnToQuery ?? returnToUrl.split('?')[1] ?? '';
    return `<!doctype html>
<html><body>
<h1>Log in to Canknowpy</h1>
${failed ? '<p>Invalid email or password.</p>' : ''}
<form method="post" action="/oauth/login">
  <input type="hidden" name="return_to" value="${escapeHtml(query)}" />
  <label>Email <input type="email" name="email" required /></label><br/>
  <label>Password <input type="password" name="password" required /></label><br/>
  <button type="submit">Log in</button>
</form>
</body></html>`;
  }
}
