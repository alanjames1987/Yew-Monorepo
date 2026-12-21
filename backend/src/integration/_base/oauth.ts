import {
  CredentialRefresher,
  IntegrationCredentials,
  reservedCredential,
  stringValue,
} from './main';

const REQUEST_TIMEOUT_MS = 2 * 60 * 1000;

/** What differs between services that sign in with OAuth 2.0. */
export interface OAuthProvider {
  name: string; // Shown in errors, e.g. "Google Drive"
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  // Extra query parameters, such as the ones that ask for a refresh token
  authorizeParams?: Record<string, string>;
}

/**
 * A response that isn't a success. It has the fields the poller reads: it
 * retries 429, 503 and 504 (after `retry-after`) and anything `retryable`,
 * and asks the user to sign in again after a 401 or `invalid_grant`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly response: {
    status: number;
    data: { error?: unknown; [key: string]: unknown };
    headers: Record<string, string>;
  };

  constructor(
    service: string,
    response: Response,
    body: string,
    retryable: boolean,
  ) {
    super(`${service} answered ${response.status}: ${body.slice(0, 300)}`);
    this.status = response.status;
    this.retryable = retryable;
    this.response = {
      status: response.status,
      data: parseObject(body),
      headers: Object.fromEntries(response.headers),
    };
  }
}

// The three static methods of an OAuth integration's class call these

export function authorizationUrl(
  provider: OAuthProvider,
  redirectUri: string,
  state: string,
  integrationConfig?: Record<string, unknown>,
): string {
  const { clientId } = clientOf(provider, integrationConfig);
  const url = new URL(provider.authorizeUrl);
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
export class OAuthClient {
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

  async getJson<T>(
    url: string,
    query: Record<string, string | number | undefined> = {},
  ): Promise<T> {
    const target = new URL(url);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        target.searchParams.set(key, String(value));
      }
    }
    const response = await this.request(target.toString());
    return (await response.json()) as T;
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);
    try {
      return await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...init,
        headers,
      });
    } catch (error) {
      // No answer at all, so it's the network: worth trying again
      const reason = error instanceof Error ? error.message : String(error);
      throw Object.assign(
        new Error(`${this.provider.name} can't be reached: ${reason}`),
        { retryable: true },
      );
    }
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
  const response = await fetch(provider.tokenUrl, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      ...grant,
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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

async function toApiError(
  service: string,
  response: Response,
): Promise<ApiError> {
  const body = await response.text();
  // Google reports its rate limits as 403
  const retryable =
    response.status >= 500 ||
    (response.status === 403 && /rateLimitExceeded/i.test(body));
  return new ApiError(service, response, body, retryable);
}

function parseObject(body: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
