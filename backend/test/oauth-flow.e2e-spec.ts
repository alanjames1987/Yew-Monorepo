import { createHash, randomBytes, randomUUID } from 'crypto';

import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'net';

import { default as request } from 'supertest';

import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { defaultOrganizationId } from './util/default-organization';
import { App } from './util/app.module';
import { userMock, createUser } from './util/user.mock';

import { MCP_CANONICAL_RESOURCE_URI } from '../src/v1/oauth-flow/oauth-flow.constants';

// Full MCP OAuth protocol flow (RFC 8414 / RFC 7591 / OAuth 2.1 + PKCE) -
// see plans/mcp-oauth-authorization.md. Exercises DCR, the
// authorize/login/consent redirect chain, authorization_code and
// refresh_token token exchange, the issued Bearer token actually working
// against the MCP endpoint, refresh rotation + replay rejection, and
// consent-revocation cascading to kill live tokens.
describe('MCP OAuth flow (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let baseUrl: string;

  const redirectUri = 'http://127.0.0.1:9999/callback';

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    await App.clearDatabase();

    await app.listen(0);
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  function pkce() {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    return { verifier, challenge };
  }

  function authorizeQuery(params: {
    clientId: string;
    challenge: string;
    state?: string;
  }) {
    const query = new URLSearchParams({
      client_id: params.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge: params.challenge,
      code_challenge_method: 'S256',
      resource: MCP_CANONICAL_RESOURCE_URI,
    });
    if (params.state) query.set('state', params.state);
    return query.toString();
  }

  async function registerClient(clientName: string) {
    const response = await request(app.getHttpServer())
      .post('/register')
      .send({ redirect_uris: [redirectUri], client_name: clientName })
      .expect(201);

    const body = JSON.parse(response.text);
    expect(body.client_id).toBeDefined();
    expect(body.token_endpoint_auth_method).toBe('none');
    return body.client_id as string;
  }

  function extractCodeFromLocation(location: string) {
    const url = new URL(location);
    expect(url.origin + url.pathname).toBe(redirectUri);
    return url.searchParams.get('code');
  }

  it('rejects registration with no redirect_uris', async () => {
    const response = await request(app.getHttpServer())
      .post('/register')
      .send({})
      .expect(400);

    const body = JSON.parse(response.text);
    expect(body.error).toBe('invalid_client_metadata');
  });

  it('exposes RFC 8414 / RFC 9728 metadata documents', async () => {
    const protectedResource = await request(app.getHttpServer())
      .get('/.well-known/oauth-protected-resource')
      .expect(200);
    expect(JSON.parse(protectedResource.text).resource).toBe(
      MCP_CANONICAL_RESOURCE_URI,
    );

    const authServer = await request(app.getHttpServer())
      .get('/.well-known/oauth-authorization-server')
      .expect(200);
    const authServerBody = JSON.parse(authServer.text);
    expect(authServerBody.authorization_endpoint).toContain('/oauth/authorize');
    expect(authServerBody.code_challenge_methods_supported).toEqual(['S256']);
  });

  it('rejects /oauth/authorize for an unregistered redirect_uri', async () => {
    const clientId = await registerClient('bad-redirect-harness');
    const { challenge } = pkce();

    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: 'http://127.0.0.1:9999/not-registered',
      response_type: 'code',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: MCP_CANONICAL_RESOURCE_URI,
    });

    const response = await request(app.getHttpServer())
      .get(`/oauth/authorize?${query.toString()}`)
      .expect(400);

    expect(response.text).toContain('redirect_uri');
  });

  it('rejects /oauth/authorize for an unknown client_id', async () => {
    const { challenge } = pkce();
    const query = new URLSearchParams({
      client_id: 'does-not-exist',
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: MCP_CANONICAL_RESOURCE_URI,
    });

    const response = await request(app.getHttpServer())
      .get(`/oauth/authorize?${query.toString()}`)
      .expect(400);

    expect(response.text).toContain('Unknown client_id');
  });

  it('rejects /oauth/authorize missing PKCE', async () => {
    const clientId = await registerClient('no-pkce-harness');
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      resource: MCP_CANONICAL_RESOURCE_URI,
    });

    const response = await request(app.getHttpServer())
      .get(`/oauth/authorize?${query.toString()}`)
      .expect(400);

    expect(response.text).toContain('PKCE');
  });

  it('rejects /oauth/authorize for a non-canonical resource', async () => {
    const clientId = await registerClient('wrong-resource-harness');
    const { challenge } = pkce();
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: 'https://not-mcp.example',
    });

    const response = await request(app.getHttpServer())
      .get(`/oauth/authorize?${query.toString()}`)
      .expect(400);

    expect(response.text).toContain(MCP_CANONICAL_RESOURCE_URI);
  });

  it('rejects management endpoints without a session', async () => {
    await request(app.getHttpServer()).get('/v1/oauth-client').expect(403);
    await request(app.getHttpServer()).get('/v1/oauth-consent').expect(403);
    await request(app.getHttpServer())
      .get('/v1/oauth-access-token')
      .expect(403);
    await request(app.getHttpServer())
      .get('/v1/oauth-refresh-token')
      .expect(403);
  });

  it(
    'runs the full flow: DCR -> login -> consent -> token -> MCP call -> ' +
      'refresh rotation -> consent revocation cascade',
    async () => {
      const clientId = await registerClient('omp-harness');
      const user = await createUser({ options, user: userMock.user });

      const agent = request.agent(app.getHttpServer());
      const { verifier, challenge } = pkce();
      const query = authorizeQuery({ clientId, challenge, state: 'xyz' });

      // Not logged in yet - backend-rendered login page, not the Svelte
      // frontend.
      const loginPage = await agent
        .get(`/oauth/authorize?${query}`)
        .expect(200);
      expect(loginPage.text).toContain(
        '<form method="post" action="/oauth/login"',
      );
      expect(loginPage.text).toContain(
        `value="${query.replace(/&/g, '&amp;')}"`,
      );

      const loginRedirect = await agent
        .post('/oauth/login')
        .type('form')
        .send({
          email: userMock.user.email,
          password: userMock.user.password,
          return_to: query,
        })
        .expect(302);
      expect(loginRedirect.headers.location).toBe(`/oauth/authorize?${query}`);

      // First time for this (user, client) pair - no consent on file yet,
      // so this redirects to the frontend consent-approval page
      // (oauth-approve.svelte) instead of issuing a code directly.
      const approveRedirect = await agent
        .get(`/oauth/authorize?${query}`)
        .expect(302);
      const approveLocation = new URL(
        approveRedirect.headers.location as string,
      );
      expect(approveLocation.origin).toBe(process.env.FRONTEND_URL);
      // Params live inside the hash's own query string (#/route?params),
      // not ahead of the hash - see buildRedirectUrl's comment.
      const [approveHashPath, approveHashQuery] = approveLocation.hash
        .slice(1)
        .split('?');
      expect(approveHashPath).toBe('/oauth-approve');
      const approveHashParams = new URLSearchParams(approveHashQuery);
      expect(approveHashParams.get('client_id')).toBe(clientId);
      expect(approveHashParams.get('state')).toBe('xyz');

      // oauth-approve.svelte calls this to show the app's display name -
      // unauthenticated by design, see the controller's own comment.
      const clientInfoResponse = await request(app.getHttpServer())
        .get(`/oauth/client-info?client_id=${clientId}`)
        .expect(200);
      expect(JSON.parse(clientInfoResponse.text).client_name).toBe(
        'omp-harness',
      );

      // The app is connected to one organization, picked on the consent
      // screen (Trello ejNdM3Ei); one the user isn't in is refused
      const organizationId = await defaultOrganizationId(options.dataSource);
      const consentBody = {
        approve: true,
        client_id: clientId,
        redirect_uri: redirectUri,
        state: 'xyz',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        resource: MCP_CANONICAL_RESOURCE_URI,
      };
      const notMember = await agent
        .post('/oauth/consent')
        .send({ ...consentBody, organizationId: randomUUID() })
        .expect(403);
      expect(JSON.parse(notMember.text).error).toBe('organization.not_member');
      await agent.post('/oauth/consent').send(consentBody).expect(403);

      const consentResponse = await agent
        .post('/oauth/consent')
        .send({ ...consentBody, organizationId })
        .expect(200);

      const { redirectUrl } = JSON.parse(consentResponse.text);
      expect(new URL(redirectUrl).searchParams.get('state')).toBe('xyz');
      const code = extractCodeFromLocation(redirectUrl);
      expect(code).toBeTruthy();

      // Wrong PKCE verifier must be rejected.
      const wrongVerifierResponse = await request(app.getHttpServer())
        .post('/oauth/token')
        .send({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: 'not-the-real-verifier',
          resource: MCP_CANONICAL_RESOURCE_URI,
        })
        .expect(400);
      expect(JSON.parse(wrongVerifierResponse.text).error).toBe(
        'invalid_grant',
      );

      // The code is single-use even on a failed exchange (redeemOne
      // deletes before verifying PKCE) - get a fresh one. Authorizing again
      // still shows the consent page, since it may be for another
      // organization, and approving the same one reuses the consent.
      const againRedirect = await agent
        .get(`/oauth/authorize?${query}`)
        .expect(302);
      expect(againRedirect.headers.location).toContain('#/oauth-approve');
      const secondConsent = await agent
        .post('/oauth/consent')
        .send({ ...consentBody, organizationId })
        .expect(200);
      const secondCode = extractCodeFromLocation(
        JSON.parse(secondConsent.text).redirectUrl,
      );

      const tokenResponse = await request(app.getHttpServer())
        .post('/oauth/token')
        .send({
          grant_type: 'authorization_code',
          code: secondCode,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: verifier,
          resource: MCP_CANONICAL_RESOURCE_URI,
        })
        .expect(200);
      expect(tokenResponse.headers['content-type']).toContain(
        'application/json',
      );
      expect(tokenResponse.headers['cache-control']).toBe('no-store');

      const tokenBody = JSON.parse(tokenResponse.text);
      expect(tokenBody.token_type).toBe('Bearer');
      expect(tokenBody.access_token).toBeTruthy();
      expect(tokenBody.refresh_token).toBeTruthy();

      // Replaying the authorization code must fail - single-use.
      const replayResponse = await request(app.getHttpServer())
        .post('/oauth/token')
        .send({
          grant_type: 'authorization_code',
          code: secondCode,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: verifier,
          resource: MCP_CANONICAL_RESOURCE_URI,
        })
        .expect(400);
      expect(JSON.parse(replayResponse.text).error).toBe('invalid_grant');

      // The issued access token actually authenticates an MCP tool call.
      const mcpClient = new Client({
        name: 'oauth-flow-e2e',
        version: '0.0.1',
      });
      const mcpTransport = new StreamableHTTPClientTransport(
        new URL(`${baseUrl}/mcp`),
        {
          requestInit: {
            headers: { Authorization: `Bearer ${tokenBody.access_token}` },
          },
        },
      );
      await mcpClient.connect(mcpTransport);

      try {
        const meResult = await mcpClient.callTool({
          name: 'user.me',
          arguments: {},
        });
        const me = meResult.structuredContent as any;
        expect(me.userId).toBe(user.id.toString());
        expect(me.email).toBe(userMock.user.email);
      } finally {
        await mcpTransport.close();
      }

      // Refresh rotation: issues a brand new access/refresh pair and
      // revokes the old access token.
      const rotateResponse = await request(app.getHttpServer())
        .post('/oauth/token')
        .send({
          grant_type: 'refresh_token',
          refresh_token: tokenBody.refresh_token,
          resource: MCP_CANONICAL_RESOURCE_URI,
        })
        .expect(200);
      const rotatedBody = JSON.parse(rotateResponse.text);
      expect(rotatedBody.access_token).not.toBe(tokenBody.access_token);
      expect(rotatedBody.refresh_token).not.toBe(tokenBody.refresh_token);

      // Replaying the now-rotated-away refresh token must fail.
      const replayedRefresh = await request(app.getHttpServer())
        .post('/oauth/token')
        .send({
          grant_type: 'refresh_token',
          refresh_token: tokenBody.refresh_token,
          resource: MCP_CANONICAL_RESOURCE_URI,
        })
        .expect(400);
      expect(JSON.parse(replayedRefresh.text).error).toBe('invalid_grant');

      // The pre-rotation access token no longer works.
      const staleTransport = new StreamableHTTPClientTransport(
        new URL(`${baseUrl}/mcp`),
        {
          requestInit: {
            headers: { Authorization: `Bearer ${tokenBody.access_token}` },
          },
        },
      );
      const staleClient = new Client({
        name: 'oauth-flow-e2e-stale',
        version: '0.0.1',
      });
      await expect(staleClient.connect(staleTransport)).rejects.toBeDefined();

      // The post-rotation access token works.
      const freshTransport = new StreamableHTTPClientTransport(
        new URL(`${baseUrl}/mcp`),
        {
          requestInit: {
            headers: {
              Authorization: `Bearer ${rotatedBody.access_token}`,
            },
          },
        },
      );
      const freshClient = new Client({
        name: 'oauth-flow-e2e-fresh',
        version: '0.0.1',
      });
      await freshClient.connect(freshTransport);

      let consentId: string;
      try {
        const freshMeResult = await freshClient.callTool({
          name: 'user.me',
          arguments: {},
        });
        expect((freshMeResult.structuredContent as any).userId).toBe(
          user.id.toString(),
        );

        const consents = await agent.get('/v1/oauth-consent').expect(200);
        expect(consents.body.pagination.total).toBe(1);
        consentId = consents.body.results[0].id;
      } finally {
        await freshTransport.close();
      }

      // Revoking the consent cascades to kill the still-live
      // post-rotation access token.
      await agent.delete(`/v1/oauth-consent/${consentId}`).expect(204);

      const revokedTransport = new StreamableHTTPClientTransport(
        new URL(`${baseUrl}/mcp`),
        {
          requestInit: {
            headers: {
              Authorization: `Bearer ${rotatedBody.access_token}`,
            },
          },
        },
      );
      const revokedClient = new Client({
        name: 'oauth-flow-e2e-revoked',
        version: '0.0.1',
      });
      await expect(
        revokedClient.connect(revokedTransport),
      ).rejects.toBeDefined();
    },
  );
});
