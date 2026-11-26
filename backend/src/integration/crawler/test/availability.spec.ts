const mockSecrets = {
  HEADLESS_CRAWLER_URL: 'http://headless-crawler:3000',
  HEADLESS_CRAWLER_TOKEN: 'secret-token',
};
jest.mock('../../../common/config/secrets', () => mockSecrets);

import { CrawlerIntegration } from '../src/main';
import { resetServiceProbeCache } from '../../../common/service-status/service-probe';

describe('CrawlerIntegration.checkAvailability', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    mockSecrets.HEADLESS_CRAWLER_URL = 'http://headless-crawler:3000';
    mockSecrets.HEADLESS_CRAWLER_TOKEN = 'secret-token';
    resetServiceProbeCache();
    fetchMock.mockReset();
    global.fetch = fetchMock as any;
  });

  it('is unavailable, without probing, when the add-on is not installed', async () => {
    mockSecrets.HEADLESS_CRAWLER_URL = '';

    const result = await CrawlerIntegration.checkAvailability();

    expect(result.available).toBe(false);
    expect(result.title).toMatch(/isn't installed/);
    expect(result.docsUrl).toContain('/add-ons/web-crawler');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is available when browserless's /active answers", async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await expect(CrawlerIntegration.checkAvailability()).resolves.toEqual({
      available: true,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://headless-crawler:3000/active?token=secret-token',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('is unavailable when browserless is down', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const result = await CrawlerIntegration.checkAvailability();

    expect(result.available).toBe(false);
    expect(result.title).toMatch(/isn't responding/);
  });
});
