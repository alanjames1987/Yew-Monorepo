import * as http from 'http';
import { AddressInfo } from 'net';

// A local stand-in for the headless-crawler render service CrawlerIntegration
// always calls (see backend/src/integration/crawler/src/main.ts,
// `fetchFromHeadlessCrawler`) - a real in-process HTTP server, not a mocked
// client call, same spirit as fake-llm-server.ts/fake-ftp-server.ts.
// Implements the one endpoint the integration actually calls: `POST
// /content` with a JSON `{ url }` body. The real headless-crawler service's
// own HTTP response is always 200/ok regardless of what the target page
// returned - the target's real status/final URL come back as
// X-Response-Code/X-Response-URL response headers instead, with the
// rendered page body as the response body. This fake reproduces exactly
// that contract.
//
// A URL with no canned page registered (via `setPage`, or after
// `removePage`) answers 404 by default - this lets a test simulate "this
// page is gone" just by not registering it / removing it, the same way
// fake-ftp-server's `removeFile` simulates a vanished file.
//
// Binds to a FIXED port (3030), unlike fake-llm-server.ts/fake-ftp-server.ts's
// dynamically-assigned ones. `HEADLESS_CRAWLER_URL` is read once, at module
// load time, by backend/src/common/config/secrets.ts - captured as soon as
// anything in a test file's own static import graph pulls that module in
// (which happens before any `beforeAll`/runtime code in the file gets a
// chance to run), so a per-test `process.env` override is always too late.
// The address has to be a real, pre-agreed one instead - 3030 matches
// `.env.test`/`.env.test.example` and the GitHub Actions e2e workflow's own
// env block, so this works the same way locally and in CI without needing
// a CI workflow change.

export interface CannedPage {
  status: number;
  html?: string;
  contentType?: string;
  // Final URL reported back via X-Response-URL, e.g. after a redirect.
  // Defaults to the requested url.
  url?: string;
}

export interface FakeHeadlessCrawlerServer {
  url: string;
  // Target URLs requested, in order (the `url` field of each POST body).
  requests: string[];
  setPage(targetUrl: string, page: CannedPage): void;
  removePage(targetUrl: string): void;
  close(): Promise<void>;
}

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });
}

// Matches `.env.test`/`.env.test.example`'s HEADLESS_CRAWLER_URL and the
// GitHub Actions e2e workflow's own env block - see the file-level comment.
const FIXED_PORT = 3030;

export async function startFakeHeadlessCrawlerServer(): Promise<FakeHeadlessCrawlerServer> {
  const pages = new Map<string, CannedPage>();
  const requests: string[] = [];

  const server = http.createServer(async (req, res) => {
    const path = (req.url || '').split('?')[0];
    if (req.method !== 'POST' || path !== '/content') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `no fake route for ${path}` }));
      return;
    }

    const body = await readBody(req);
    const targetUrl = String(body.url || '');
    requests.push(targetUrl);

    const page = pages.get(targetUrl);
    if (!page) {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'X-Response-Code': '404',
        'X-Response-URL': targetUrl,
      });
      res.end('<html><body>not found</body></html>');
      return;
    }

    res.writeHead(200, {
      'Content-Type': page.contentType || 'text/html',
      'X-Response-Code': String(page.status),
      'X-Response-URL': page.url || targetUrl,
    });
    res.end(page.html || '');
  });

  await new Promise<void>((resolve) =>
    server.listen(FIXED_PORT, '127.0.0.1', resolve),
  );
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://localhost:${port}`,
    requests,
    setPage: (targetUrl, page) => pages.set(targetUrl, page),
    removePage: (targetUrl) => pages.delete(targetUrl),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
