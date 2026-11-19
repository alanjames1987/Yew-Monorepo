import { getCredentialVisibility } from './credential-visibility';

describe('getCredentialVisibility (m63qIzLZ)', () => {
  const controlFlow = [
    { name: 'oauth_link', type: 'link' },
    { name: 'serverUrl', type: 'url' },
    { name: 'apiKey', type: 'password' },
    { name: 'privateFeedUrl', type: 'text', redacted: true },
    { name: 'indexImageSubtitles', type: 'boolean' },
    { name: 'ocrThreads', type: 'text' },
  ];

  it('returns declared non-secret values, including false booleans', () => {
    const result = getCredentialVisibility(controlFlow, {
      serverUrl: 'https://jf.example.com',
      indexImageSubtitles: false,
      ocrThreads: '1',
    });
    expect(result).toEqual({
      credentials: {
        serverUrl: 'https://jf.example.com',
        indexImageSubtitles: false,
        ocrThreads: '1',
      },
      redacted: [],
    });
  });

  it('omits password and redacted fields from credentials and lists them', () => {
    const result = getCredentialVisibility(controlFlow, {
      serverUrl: 'https://jf.example.com',
      apiKey: 'secret',
      privateFeedUrl: 'https://x/?token=abc',
    });
    expect(result.credentials).toEqual({
      serverUrl: 'https://jf.example.com',
    });
    expect(result.redacted).toEqual(['apiKey', 'privateFeedUrl']);
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(JSON.stringify(result)).not.toContain('token=abc');
  });

  it('omits an empty redacted field entirely', () => {
    expect(getCredentialVisibility(controlFlow, { apiKey: '' })).toEqual({
      credentials: {},
      redacted: [],
    });
  });

  it('fails closed on keys not declared in controlFlow (e.g. OAuth tokens)', () => {
    const result = getCredentialVisibility(controlFlow, {
      accessToken: 'tok',
      refreshToken: 'ref',
      oauth_link: 'x',
    });
    expect(result).toEqual({ credentials: {}, redacted: [] });
  });

  it('returns nothing without a controlFlow array or credentials', () => {
    expect(getCredentialVisibility(undefined, { a: 1 })).toEqual({
      credentials: {},
      redacted: [],
    });
    expect(getCredentialVisibility(controlFlow, null)).toEqual({
      credentials: {},
      redacted: [],
    });
  });
});
