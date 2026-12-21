# RSS Integration

Indexes the articles in RSS, Atom, RDF and JSON feeds. One article is one
result, and clicking it opens the article.

```
start -> readFeed (per feed)
```

- **start** queues each feed, and removes the articles of feeds that were taken
  off the list.
- **readFeed** reads the feed with `feedsmith`, and saves new and edited
  articles. It sends the last `ETag` and `Last-Modified`, so an unchanged feed
  is a 304.

An article that's no longer in a feed isn't removed: feeds only list the latest
ones.

## Identity

`rss:<hash of feed URL>:<hash of article id>`. The article id is its guid, else
its link, else its text. `metadata.contentHash` notices edits, because feeds
rarely date them.

## Tests

`test/test.spec.ts` covers each format. The integration was also run against
real RSS, Atom and JSON feeds.
