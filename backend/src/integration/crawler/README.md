# Crawler Integration

Crawls one website from a seed URL, following links on the same host, and
indexes each page. One page is one result, and clicking it opens the page.
Every page is rendered in a headless browser, so JavaScript-built pages work;
there is no plain-HTTP fallback.

## Task Flow

```
start -> crawlPage (seed, depth 0) -> crawlPage (one per new link, depth + 1)
```

- **start** queues a `crawlPage` for `seedUrl` at depth 0.
- **crawlPage** skips the URL unless it's `http`/`https` on exactly the seed's
  host (no subdomains) and the refresh policy says to fetch it (see
  [Refresh](#refresh)). It renders the page, saves it, and, when the status
  is 2xx, the content type is HTML and `depth < maxDepth`, queues a
  `crawlPage` for each same-host link that should be fetched. The payload
  is only `{ url, depth }`, so the producer's job-id dedup collapses a URL
  linked from many pages into one queued task.

Links are pulled from `<a href>` with a regex, entity-decoded and resolved
against the final URL. MediaWiki machinery is skipped (`isNonContentUrl`):
`api.php`, `Special:` pages, and URLs with `action`, `oldid`, `diff`,
`curid`, `printable`, `veaction`, `returnto` or `returntoquery`. The crawler
doesn't read `robots.txt`.

`maxDepth` defaults to 2. A stored `0` also becomes 2, because the value is
read as `Number(maxDepth || 2)`.

## Rendering

`request()` posts `{ url, gotoOptions: { waitUntil: 'networkidle2' } }` to
`HEADLESS_CRAWLER_URL/content` (with `HEADLESS_CRAWLER_TOKEN`, and a
`--proxy-server` launch arg when `HEADLESS_CRAWLER_PROXY_SERVER` is set).
The browser service always answers 200 itself; the page's real status and
final URL come back in the `X-Response-Code` and `X-Response-URL` headers.

A non-2xx answer from the browser service itself (429 when its queue is
full) is thrown with its status, so the poller retries a 429, 503 or 504.

`checkAvailability()` (`src/availability.ts`) reports the integration
unavailable when `HEADLESS_CRAWLER_URL` is unset or the browser doesn't
answer `GET /active`. The add form shows that warning, and nothing is crawled
until it's fixed.

## Identity

The external id is the normalized URL after redirects: lowercased scheme and
host, no fragment, no default port, no trailing slash, collapsed slashes,
and query parameters sorted. The timestamp is the time of the fetch.

## Content

- `title`: the `<title>`, entity-decoded, or the URL when there is none.
- `body`: the HTML with scripts, styles and tags stripped, first 10,000
  characters.
- `source`: the page URL. `toSearchableText` adds it to title and body (also
  capped at 10,000).
- `metadata`: `canonicalUrl`, `statusCode`, `contentType`, `discoveredAt` and
  the full `html`.

Pages with a non-2xx status other than the cases below are saved like any
other page; only their links aren't followed.

## Refresh

`refreshMode` and `refreshIntervalMinutes` come from the credentials, falling
back to `user_integration.config`. `shouldFetch` decides per URL:

- not saved yet: fetch;
- force re-sync (`forceRefetch`) or `always`: fetch;
- `new_only` (default): never fetch again;
- `stale_only`: fetch when the saved row's timestamp is older than
  `refreshIntervalMinutes` (default 1440, minimum 1).

Because links are only discovered on pages that get fetched, `new_only` stops
finding new pages after the first crawl.

## Updates and Deletes

A refetched page goes through reconciliation like any other output, so a
changed page updates its row. A page that was saved before and now returns
404 is emitted as `deleted: true` and removed. A 404 on a page never saved is
just skipped. With `new_only`, known pages are never refetched, so their
deletes are never seen.

## Proxy Rotation

When the page's status is in `HEADLESS_CRAWLER_ROTATE_ON_STATUS` (default
429 and 503), the site is treated as throttling the exit IP. The crawler
posts to `HEADLESS_CRAWLER_PROXY_ROTATE_URL` for a new Tor identity (skipped
when unset; a failed rotation is only logged), then throws an error with
`retryable = true`, so the poller retries the task with backoff. The error
page is never saved.

## Limits

All crawler tasks share `CRAWLER_BROWSER_SESSIONS` concurrent runs across
every crawler integration (see `_polling/README.md`).

## Tests

`test/` covers crawling, URL normalization, link filtering, availability,
404 deletes and rotate-on-status, with `fetch` mocked. `backend/test/v1/user-integration-content/crawler-reconciliation.e2e-spec.ts`
runs reconciliation against a real database.
