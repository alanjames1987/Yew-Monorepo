import { GmailIntegration, GmailAuthCredentials } from '../src/main';

// Gmail logs that it has credentials and how long they are, never any of
// their text: even a prefix of a token in the logs is a leak
describe('GmailIntegration credential logging', () => {
  it('never logs any part of a token or the client secret', async () => {
    const secrets = {
      accessToken: 'ya29.ACCESS-TOKEN-SECRET',
      refreshToken: '1//REFRESH-TOKEN-SECRET',
      clientSecret: 'GOCSPX-CLIENT-SECRET',
    };
    const logged: unknown[] = [];
    const record = (...values: unknown[]) => {
      logged.push(...values);
    };
    const integration = new GmailIntegration(
      new GmailAuthCredentials({ clientId: 'client-id', ...secrets }),
      undefined,
      undefined,
      'user-integration-1',
      {
        logWithContext: record,
        warnWithContext: record,
        errorWithContext: record,
      } as never,
    );

    await integration.initialize();

    const text = JSON.stringify(logged);
    expect(text).toContain('accessTokenLength');
    for (const secret of Object.values(secrets)) {
      // Any 4 characters in a row from the secret
      for (let index = 0; index + 4 <= secret.length; index++) {
        expect(text).not.toContain(secret.slice(index, index + 4));
      }
    }
  });
});
