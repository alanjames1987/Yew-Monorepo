import {
  defaultCorsOrigins,
  postgresSslOption,
  sessionCookieDomain,
} from './deployment';

describe('deployment settings', () => {
  describe('postgresSslOption', () => {
    it('uses TLS only when POSTGRES_SSL is on', () => {
      expect(postgresSslOption(true)).toEqual({ rejectUnauthorized: false });
      expect(postgresSslOption(false)).toBe(false);
    });
  });

  describe('sessionCookieDomain', () => {
    it('keeps the hosted service on its shared domain', () => {
      expect(sessionCookieDomain('production', 'yewsearch.com')).toBe(
        'yewsearch.com',
      );
    });

    it("doesn't fall back to yewsearch.com for a self-hosted production install", () => {
      expect(sessionCookieDomain('production', undefined)).toBeUndefined();
      expect(sessionCookieDomain('production', '  ')).toBeUndefined();
    });

    it('ignores SESSION_DOMAIN outside production, as before', () => {
      expect(
        sessionCookieDomain('development', 'yewsearch.com'),
      ).toBeUndefined();
      expect(sessionCookieDomain(undefined, 'localhost')).toBeUndefined();
    });
  });

  describe('defaultCorsOrigins', () => {
    it('allows the web app in production', () => {
      expect(
        defaultCorsOrigins('production', 'https://yew.example.home'),
      ).toEqual(['https://yew.example.home']);
    });

    it('never defaults to yewsearch.com', () => {
      expect(defaultCorsOrigins('production', undefined)).not.toContain(
        'https://app.yewsearch.com',
      );
    });

    it('allows the Vite dev server outside production', () => {
      expect(
        defaultCorsOrigins('development', 'http://localhost:3000'),
      ).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
    });
  });
});
