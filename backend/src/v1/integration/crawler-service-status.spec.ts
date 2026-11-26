const mockSecrets = {
  HEADLESS_CRAWLER_URL: 'http://headless-crawler:3000',
  HEADLESS_CRAWLER_TOKEN: 'secret-token',
  HEADLESS_CRAWLER_PROXY_SERVER: '',
};
jest.mock('../../common/config/secrets', () => mockSecrets);

import { readCrawlerServiceStatus } from './crawler-service-status';
import { resetServiceProbeCache } from '../../common/service-status/service-probe';

describe('readCrawlerServiceStatus', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    mockSecrets.HEADLESS_CRAWLER_URL = 'http://headless-crawler:3000';
    mockSecrets.HEADLESS_CRAWLER_TOKEN = 'secret-token';
    mockSecrets.HEADLESS_CRAWLER_PROXY_SERVER = '';
    resetServiceProbeCache();
    fetchMock.mockReset();
    global.fetch = fetchMock as any;
  });

  it('reports not configured, without probing, when HEADLESS_CRAWLER_URL is unset', async () => {
    mockSecrets.HEADLESS_CRAWLER_URL = '';

    await expect(readCrawlerServiceStatus()).resolves.toEqual({
      configured: false,
      reachable: false,
      proxyConfigured: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("probes browserless's /active with its token", async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await expect(readCrawlerServiceStatus()).resolves.toEqual({
      configured: true,
      reachable: true,
      proxyConfigured: false,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://headless-crawler:3000/active?token=secret-token',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('reports unreachable when browserless is down', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(readCrawlerServiceStatus()).resolves.toMatchObject({
      configured: true,
      reachable: false,
    });
  });

  it('reports whether pages go through the proxy', async () => {
    mockSecrets.HEADLESS_CRAWLER_PROXY_SERVER = 'socks5://yew-proxy:9050';
    fetchMock.mockResolvedValue({ ok: true });

    await expect(readCrawlerServiceStatus()).resolves.toMatchObject({
      proxyConfigured: true,
    });
  });
});
