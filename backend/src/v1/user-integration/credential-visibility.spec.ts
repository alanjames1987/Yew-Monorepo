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
    expect(result.settings).toEqual({
      serverUrl: 'https://jf.example.com',
      indexImageSubtitles: false,
      ocrThreads: '1',
    });
  });

  it('never returns password or redacted values, only their names when set', () => {
    const result = getCredentialVisibility(controlFlow, {
      apiKey: 'secret',
      privateFeedUrl: 'https://x/?token=abc',
    });
    expect(result.settings).toEqual({});
    expect(result.redactedSettings).toEqual(['apiKey', 'privateFeedUrl']);
  });

  it('does not report an empty redacted field as set', () => {
    const result = getCredentialVisibility(controlFlow, { apiKey: '' });
    expect(result.redactedSettings).toEqual([]);
  });

  it('fails closed on keys not declared in controlFlow (e.g. OAuth tokens)', () => {
    const result = getCredentialVisibility(controlFlow, {
      accessToken: 'tok',
      refreshToken: 'ref',
      oauth_link: 'x',
    });
    expect(result).toEqual({ settings: {}, redactedSettings: [] });
  });

  it('returns nothing without a controlFlow array or credentials', () => {
    expect(getCredentialVisibility(undefined, { a: 1 })).toEqual({
      settings: {},
      redactedSettings: [],
    });
    expect(getCredentialVisibility(controlFlow, null)).toEqual({
      settings: {},
      redactedSettings: [],
    });
  });
});
