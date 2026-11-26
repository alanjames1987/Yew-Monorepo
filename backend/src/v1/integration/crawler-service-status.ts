import {
  HEADLESS_CRAWLER_PROXY_SERVER,
  HEADLESS_CRAWLER_TOKEN,
  HEADLESS_CRAWLER_URL,
} from '../../common/config/secrets';
import { probeService } from '../../common/service-status/service-probe';

// Whether the optional web crawler add-on is installed and answering, so
// the integration pages can tell a homelab user to set it up instead of
// letting them create a crawler integration whose every crawl fails.
// - configured: HEADLESS_CRAWLER_URL is set. The crawler renders every page
//   through browserless and has no fallback without it.
// - reachable: browserless's GET /active answers (204 when up). It needs
//   the token like every other browserless route.
// - proxyConfigured: pages go out through the Tor proxy. Optional - shown
//   so the docs can say what it adds, not treated as a problem.
export interface CrawlerServiceStatus {
  configured: boolean;
  reachable: boolean;
  proxyConfigured: boolean;
}

export async function readCrawlerServiceStatus(): Promise<CrawlerServiceStatus> {
  const proxyConfigured = Boolean(HEADLESS_CRAWLER_PROXY_SERVER);
  if (!HEADLESS_CRAWLER_URL) {
    return { configured: false, reachable: false, proxyConfigured };
  }

  const url = new URL('/active', HEADLESS_CRAWLER_URL);
  if (HEADLESS_CRAWLER_TOKEN) {
    url.searchParams.set('token', HEADLESS_CRAWLER_TOKEN);
  }
  const reachable = await probeService('crawler', url.toString());
  return { configured: true, reachable, proxyConfigured };
}
