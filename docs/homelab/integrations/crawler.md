---
title: Crawler
sidebar_label: Crawler
---

# Crawler

Crawls a website: starts at one page, follows that site's links, and indexes each page.

**Objective:** index a website in Yew Search.

**Done when:** pages from the website show up in search results.

## Before You Start

The Crawler needs the [web crawler add-on](/homelab/add-ons/web-crawler), two extra containers that load pages in a real browser. Install it first. Without it, the add form shows "The web crawler add-on isn't installed". You can still save the integration, but nothing is crawled until the add-on is running.

## Add a Website

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **Crawler**.
2. Optionally, enter a **Name** for it.
3. Enter the **Seed URL**: the page to start from, such as a site's home page.
4. Choose a **Max Crawl Depth**. Start small (2 or 3), because the number of pages grows quickly with depth.
5. Set **Refresh Mode**. For a site that changes, use `stale_only` (see [Refresh Mode](#refresh-mode)).
6. Click **Add Integration**.

The first pages show up in search within a few minutes. The integration's page in [My Integrations](/homelab/integrations/my-integrations) shows how many it has indexed so far. Add the Crawler again for each website you want indexed.

| Field | Default | What it does |
|---|---|---|
| Seed URL | (required) | The page to start from, such as `https://example.com` |
| Max Crawl Depth | `2` | How many links away from the seed page to go. The form suggests 0 to 10, but `0` is treated as `2`, so use 1 or more. |
| Refresh Mode | `new_only` | Which pages to fetch again on later syncs (see [Refresh Mode](#refresh-mode)). Use `stale_only` for a site that changes. |
| Refresh Interval (Minutes) | `1440` | With `stale_only`, how old a page must be before it's fetched again. Minimum `1`. |

## What It Indexes

- Only pages on the same host name as the Seed URL. Links to other sites and to subdomains (`blog.example.com` from `example.com`) are skipped.
- Each page's text with the HTML removed, up to the first 10,000 characters. Text after that isn't searchable.
- The title is the page's `<title>`, or its URL when it has none. The page's URL is searchable too.
- Wiki housekeeping links are skipped: MediaWiki `Special:` pages, `api.php`, and links with `action=`, `oldid=` or `diff=`.
- The crawler doesn't read `robots.txt`.

Clicking a result opens the page on the site. When a page Yew Search already has returns 404 on a later fetch, Yew Search removes it from search. With `new_only`, known pages are never fetched again, so removed pages stay in search.

## Refresh Mode

**Refresh Mode** decides which pages are fetched again on later syncs.

| Value | What it does |
|---|---|
| `new_only` | A page Yew Search already has is never fetched again. Since links are only found on pages that get fetched, later syncs don't find pages added to the site after the first crawl, and don't notice removed pages. |
| `stale_only` | Pages are fetched again once they're older than **Refresh Interval (Minutes)**, which also finds new links and removed pages. |
| `always` | Every page is fetched again on every sync. |

For a website that changes, use `stale_only`. `new_only` suits a site that never changes, or a one-time crawl.

How often a sync runs is set separately, on the integration's **Sync Settings** tab in [My Integrations](/homelab/integrations/my-integrations#sync-settings).

## Troubleshooting

For problems with the browser or proxy containers, see the add-on's [troubleshooting](/homelab/add-ons/web-crawler#troubleshooting).

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
