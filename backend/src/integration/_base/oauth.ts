import {
  CredentialRefresher,
  IntegrationCredentials,
  reservedCredential,
  stringValue,
} from './main';
import {
  ApiRequester,
  getJson,
  QueryParameters,
  sendRequest,
  toApiError,
} from './http';

/** What differs between services that sign in with OAuth 2.0. */
export interface OAuthProvider {
  name: string; // Shown in errors, e.g. "Google Drive"
  // Either may hold {tenant}, for the tenantId in the integration's
  // configuration or "common" without one (Microsoft), or {site}, for its
  // siteUrl (Salesforce's My Domain)
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  // Extra query parameters, such as the ones that ask for a refresh token
  authorizeParams?: Record<string, string>;
}

// The three static methods of an OAuth integration's class call these

export function authorizationUrl(
  provider: OAuthProvider,
  redirectUri: string,
  state: string,
  integrationConfig?: Record<string, unknown>,
): string {
  const { clientId } = clientOf(provider, integrationConfig);
  const url = new URL(
    withPlaceholders(provider.authorizeUrl, integrationConfig),
  );
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: provider.scopes.join(' '),
    state,
    ...provider.authorizeParams,
  }).toString();
  return url.toString();
}

export function exchangeCode(
  provider: OAuthProvider,
  code: string,
  redirectUri: string,
  integrationConfig?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return requestTokens(provider, integrationConfig, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });
}

export function tokenCredentials(
  tokens: Record<string, unknown>,
): IntegrationCredentials {
  const accessToken = stringValue(tokens.access_token);
  const refreshToken = stringValue(tokens.refresh_token);
  if (!accessToken || !refreshToken) {
    throw new Error('The OAuth response has no access or refresh token');
  }
  return { accessToken, refreshToken };
}

/** Calls a service's API as the signed-in user, refreshing an old token. */
export class OAuthClient implements ApiRequester {
  private readonly provider: OAuthProvider;
  private readonly integrationConfig: Record<string, unknown>;
  private readonly refresher?: CredentialRefresher;
  private readonly userIntegrationId?: string;
  private accessToken: string;

  constructor(
    provider: OAuthProvider,
    credentials: IntegrationCredentials,
    refresher?: CredentialRefresher,
    userIntegrationId?: string,
  ) {
    this.provider = provider;
    this.integrationConfig = reservedCredential(
      credentials,
      '__integrationConfig',
    );
    this.refresher = refresher;
    this.userIntegrationId = userIntegrationId;
    this.accessToken = stringValue(credentials.accessToken) ?? '';
  }

  /** A successful response, or an ApiError. */
  async request(url: string, init: RequestInit = {}): Promise<Response> {
    let response = await this.send(url, init);
    if (response.status === 401 && this.canRefresh()) {
      await this.refresh();
      response = await this.send(url, init);
    }
    if (!response.ok) {
      throw await toApiError(this.provider.name, response);
    }
    return response;
  }

  getJson<T>(url: string, query?: QueryParameters): Promise<T> {
    return getJson(this, url, query);
  }

  private send(url: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);
    return sendRequest(this.provider.name, url, { ...init, headers });
  }

  private canRefresh(): boolean {
    return Boolean(this.refresher && this.userIntegrationId);
  }

  /** The refresher holds a lock, so parallel tasks refresh only once. */
  private async refresh(): Promise<void> {
    const credentials = await this.refresher.getOAuthCredentials(
      this.userIntegrationId,
      async (current) => {
        const refreshToken = stringValue(current.refreshToken) ?? '';
        const tokens = await requestTokens(
          this.provider,
          this.integrationConfig,
          { grant_type: 'refresh_token', refresh_token: refreshToken },
        );
        // Services that don't replace the refresh token leave it out
        return tokenCredentials({ refresh_token: refreshToken, ...tokens });
      },
    );
    this.accessToken = stringValue(credentials.accessToken) ?? '';
  }
}

async function requestTokens(
  provider: OAuthProvider,
  integrationConfig: Record<string, unknown> | undefined,
  grant: Record<string, string>,
): Promise<Record<string, unknown>> {
  const { clientId, clientSecret } = clientOf(provider, integrationConfig);
  const tokenUrl = withPlaceholders(provider.tokenUrl, integrationConfig);
  const response = await sendRequest(provider.name, tokenUrl, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      ...grant,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (!response.ok) {
    throw await toApiError(provider.name, response);
  }
  return (await response.json()) as Record<string, unknown>;
}

// Each user registers their own app with the service, and there's no shared
// one to fall back to
function clientOf(
  provider: OAuthProvider,
  integrationConfig: Record<string, unknown> | undefined,
): { clientId: string; clientSecret: string } {
  const clientId = stringValue(integrationConfig?.clientId);
  const clientSecret = stringValue(integrationConfig?.clientSecret);
  if (!clientId || !clientSecret) {
    throw new Error(
      `${provider.name} is not configured: set your OAuth client ID and client secret in the integration configuration before connecting.`,
    );
  }
  return { clientId, clientSecret };
}

function withPlaceholders(
  url: string,
  integrationConfig: Record<string, unknown> | undefined,
): string {
  const tenant = stringValue(integrationConfig?.tenantId)?.trim() || 'common';
  return url
    .replace('{tenant}', encodeURIComponent(tenant))
    .replace('{site}', () => {
      return siteUrl(integrationConfig);
    });
}

/** The https origin of the siteUrl in the integration's configuration. */
export function siteUrl(
  integrationConfig: Record<string, unknown> | undefined,
): string {
  const site = stringValue(integrationConfig?.siteUrl)?.trim() ?? '';
  try {
    const url = new URL(/^https?:\/\//i.test(site) ? site : `https://${site}`);
    return `https://${url.host}`;
  } catch {
    throw new Error(
      'The integration is not configured: set its site URL in the integration configuration before connecting.',
    );
  }
}
