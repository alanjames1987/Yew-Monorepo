import { IntegrationAvailability } from '../../_base/main';
import {
  HEADLESS_CRAWLER_TOKEN,
  HEADLESS_CRAWLER_URL,
} from '../../../common/config/secrets';
import { probeService } from '../../../common/service-status/service-probe';

const DOCS_URL = 'https://docs.yewsearch.com/homelab/add-ons/web-crawler';

// The crawler renders every page through browserless and has no fallback,
// so it can only run when the web crawler add-on is installed
// (HEADLESS_CRAWLER_URL set) and browserless answers. GET /active returns
// 204 when it's up, and needs the token like every browserless route.
export async function checkCrawlerAvailability(): Promise<IntegrationAvailability> {
  if (!HEADLESS_CRAWLER_URL) {
    return {
      available: false,
      title: "The web crawler add-on isn't installed",
      message:
        'The Crawler renders pages in a headless browser that runs in its own container. You can add a website, but nothing will be crawled until the add-on is installed.',
      docsUrl: DOCS_URL,
    };
  }

  const url = new URL('/active', HEADLESS_CRAWLER_URL);
  if (HEADLESS_CRAWLER_TOKEN) {
    url.searchParams.set('token', HEADLESS_CRAWLER_TOKEN);
  }
  if (await probeService('crawler', url.toString())) {
    return { available: true };
  }

  return {
    available: false,
    title: "The web crawler isn't responding",
    message:
      "Yew Search is set up to crawl, but the headless browser isn't answering. Crawls will fail until it's running again.",
    docsUrl: DOCS_URL,
  };
}
