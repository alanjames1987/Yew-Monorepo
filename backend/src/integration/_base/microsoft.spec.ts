import { microsoftProvider } from './microsoft';
import { authorizationUrl, exchangeCode } from './oauth';

describe('microsoftProvider', () => {
  const provider = microsoftProvider('Outlook', ['Mail.Read']);
  const config = { clientId: 'app', clientSecret: 'secret' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('signs in at the tenant given, or at "common"', () => {
    const own = new URL(
      authorizationUrl(provider, 'https://canknowpy/callback', 'state', {
        ...config,
        tenantId: ' contoso-id ',
      }),
    );
    const any = new URL(
      authorizationUrl(provider, 'https://canknowpy/callback', 'state', config),
    );

    expect(own.pathname).toBe('/contoso-id/oauth2/v2.0/authorize');
    expect(any.pathname).toBe('/common/oauth2/v2.0/authorize');
    expect(own.searchParams.get('scope')).toBe(
      'offline_access User.Read Mail.Read',
    );
  });

  it('asks the same tenant for tokens', async () => {
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        Response.json({ access_token: 'a', refresh_token: 'r' }),
      );

    await exchangeCode(provider, 'code', 'https://canknowpy/callback', {
      ...config,
      tenantId: 'contoso-id',
    });

    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://login.microsoftonline.com/contoso-id/oauth2/v2.0/token',
    );
  });
});
