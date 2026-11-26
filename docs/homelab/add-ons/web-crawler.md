---
title: Web crawler
sidebar_label: Web crawler
---

# Web crawler

**Objective:** add the web crawler to a running homelab install and get a
website's pages into search.

**Done when:** pages from a website you added show up in search results.

## What the web crawler does

The **Crawler** integration starts at a page you give it, follows that site's
links to the depth you choose, and indexes each page it finds. It keeps
crawling on a schedule, so pages that change get updated.

The add-on is two containers:

- **A headless browser** (browserless Chromium) that loads each page the way
  your browser does, JavaScript included. Many sites render their content
  with JavaScript, and a plain download would find an empty page. The
  Crawler integration always renders through this browser, which is why it
  can't run without the add-on.
- **A Tor proxy** that the browser fetches pages through. Sites that limit
  how many pages one address can load see different addresses instead of
  your home IP. When a site answers "too many requests" (429) or "busy"
  (503), the crawler asks the proxy for a new address and tries the page
  again later.

## What it costs

- **Memory:** the browser idles at about 210 MB and is capped at 2 GB while
  it renders. The proxy uses about 40 MB.
- **CPU:** rendering a page is real work. The browser renders one page at a
  time and is capped at 2 CPU cores, so a big crawl takes a while instead of
  taking over the machine.
- **Speed:** pages load more slowly through Tor than directly. Some sites
  block Tor addresses entirely.

## Before you start

You need a working [homelab install](/homelab/getting-started/server-deployment).

## 1. Add the two tokens

The browser and the proxy each need a token, so nothing else on your network
can use them. Generate two:

```bash
openssl rand -hex 24
openssl rand -hex 24
```

Put them in your `.env`:

```bash
CRAWLER_TOKEN=<first value>
CRAWLER_PROXY_TOKEN=<second value>
```

## 2. Start the crawler

The crawler ships as its own compose file, `crawler.yaml`, next to
`docker-compose.yaml`. Start it by adding a second `-f`:

```bash
docker compose -f docker-compose.yaml -f crawler.yaml up -d
```

This starts the browser and the proxy, and restarts the backend with
`HEADLESS_CRAWLER_URL` set, which is what tells the backend the crawler is
installed. The proxy takes 60 to 90 seconds to connect to Tor, and the
browser waits for it.

:::warning Keep both files on every command
From now on, pass both `-f` flags to every command, including `pull`, `logs`
and `down`. If you also use the agent, include all three:
`-f docker-compose.yaml -f agent.yaml -f crawler.yaml`.
:::

Check both started:

```bash
docker compose -f docker-compose.yaml -f crawler.yaml ps headless-crawler crawler-proxy
```

Both should be `Up`, and the proxy `healthy`.

## 3. Add a website

1. In Yew, open **Integrations** and add **Crawler**.
2. Enter the **Seed URL**: the page to start from, such as a site's home
   page.
3. Choose a **Max Crawl Depth**: how many links away from the seed page to
   go. Start small (2 or 3). Depth grows the number of pages quickly.
4. Choose how often to refresh.

The first pages show up in search within a few minutes. The integration's
page shows how many it has indexed so far.

## Settings

These go in `.env`:

| Setting | Default | What it does |
|---|---|---|
| `CRAWLER_TOKEN` | (required) | Token the backend uses to reach the browser |
| `CRAWLER_PROXY_TOKEN` | (required) | Token the backend uses to ask the proxy for a new address |
| `CRAWLER_PROXY_ROTATE_MINUTES` | `10` | Minutes between scheduled address changes. `0` turns the timer off. The crawler still asks for a new address when a site answers 429 or 503. |

## Troubleshooting

**The Crawler integration says "The web crawler add-on isn't installed".** The
backend doesn't have `HEADLESS_CRAWLER_URL` set, which usually means Yew was
started without `crawler.yaml`. Run `up -d` again with both files:

```bash
docker compose -f docker-compose.yaml -f crawler.yaml up -d
```

**It says "The web crawler isn't responding".** The backend is set up to
crawl, but the browser isn't answering. Check that it's running, then read
its log and the proxy's:

```bash
docker compose -f docker-compose.yaml -f crawler.yaml ps headless-crawler crawler-proxy
docker compose -f docker-compose.yaml -f crawler.yaml logs headless-crawler crawler-proxy --tail 50
```

The browser won't start until the proxy is healthy, so a proxy stuck
connecting to Tor keeps both down. The page checks again at most every 30
seconds, so reload it once they're up.

**Pages fail with 429 or 503.** The site is limiting requests. The crawler
asks the proxy for a new address and retries on its own. The proxy log shows
`Identity rotated (on-demand)` each time. If a site keeps refusing, it may
block Tor entirely.

## Removing the crawler

Start Yew without `crawler.yaml`, and remove its containers:

```bash
docker compose -f docker-compose.yaml up -d --remove-orphans
```

Crawled pages stay searchable. Existing Crawler integrations stop updating
until you add the crawler back.
