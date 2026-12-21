---
title: RSS
sidebar_label: RSS
---

# RSS

Indexes the articles in RSS, Atom and JSON feeds.

**Objective:** make the articles of the sites you follow searchable in Yew Search.

**Done when:** articles from your feeds show up in search results.

## Before You Start

You need the address of each feed. Many sites link to it with an RSS icon, or have it at an address like `/feed`, `/rss.xml` or `/atom.xml`. The address of the website itself doesn't work.

GitHub has feeds too: add `.atom` to a project's releases page, such as `https://github.com/owner/repository/releases.atom`.

## Add the Integration

1. In Yew Search, open **Browse Integrations** and click **Add Integration** next to **RSS**.
2. Optionally, enter a **Name**.
3. Enter the **Feed URLs**, with commas between them.
4. Click **Add Integration**.

The first sync starts in the background.

## What It Indexes

- Each article's title, author, categories and the text that's in the feed. Some feeds hold the whole article, others only a summary. Yew Search doesn't open the article's page. To index whole pages, use the [Crawler](/homelab/integrations/crawler).
- A feed only lists its latest articles, so older ones can't be indexed. From the day you add a feed, its articles stay searchable, even after they drop off the feed.
- Edited articles are updated while they're still in the feed.

Clicking a result opens the article.

Taking a feed off the list removes its articles on the next sync.

## Private Feeds

If a feed asks for a username and password, put them in the address: `https://username:password@example.com/feed`. If one contains a special character such as `@`, write it percent-encoded, such as `%40`. The password is visible to anyone who can see the integration's settings.

## Troubleshooting

**The error says "isn't a feed".** The address opens a web page. Look for the feed's own address on that page.

**The error says "answered 403" or "answered 404".** The site blocks feed readers, or the feed has moved. Open the address in your browser to check.

**Still stuck?** Ask at [answers.yewsearch.com](https://answers.yewsearch.com). It searches these docs with Yew Search and writes an answer with links to the pages it used.
