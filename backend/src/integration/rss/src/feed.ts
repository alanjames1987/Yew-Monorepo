import { createHash } from 'crypto';

import { parseFeed as parse } from 'feedsmith';

import { htmlToText } from '../../../common/html-text/html-to-text';

export interface Article {
  id: string; // Unique in its feed
  title: string;
  text: string;
  url: string | null;
  authors: string[];
  categories: string[];
  publishedAt: Date | null;
}

export interface Feed {
  title: string;
  articles: Article[];
}

/** What the formats have in common. Text can still be HTML. */
interface RawArticle {
  id?: string;
  title?: string;
  html?: string;
  url?: string;
  authors?: (string | undefined)[];
  categories?: (string | undefined)[];
  date?: unknown; // As written in the feed, so not always a date
}

/**
 * Reads an RSS, Atom, RDF or JSON feed.
 *
 * @param feedUrl - Without a login, because it completes relative links
 * @throws {Error} When the text isn't a feed
 */
export function parseFeed(text: string, feedUrl: string): Feed {
  const { title, articles } = rawFeed(text, feedUrl);
  return {
    title: htmlToText(title) || new URL(feedUrl).hostname,
    articles: articles.map((article) => {
      return toArticle(article, feedUrl);
    }),
  };
}

function rawFeed(
  text: string,
  feedUrl: string,
): { title?: string; articles: RawArticle[] } {
  const { format, feed } = parseText(text, feedUrl);

  if (format === 'atom') {
    return {
      title: feed.title?.value,
      articles: (feed.entries ?? []).map((entry) => {
        const link = entry.links?.find(({ rel }) => {
          return !rel || rel === 'alternate';
        });
        return {
          id: entry.id,
          title: entry.title?.value,
          html: entry.content?.value || entry.summary?.value,
          url: link?.href,
          authors: entry.authors?.map(({ name }) => {
            return name;
          }),
          categories: entry.categories?.map(({ label, term }) => {
            return label || term;
          }),
          date: entry.published || entry.updated,
        };
      }),
    };
  }

  if (format === 'json') {
    return {
      title: feed.title,
      articles: (feed.items ?? []).map((item) => {
        return {
          id: item.id,
          title: item.title,
          html: item.content_html || item.content_text || item.summary,
          url: item.url || item.external_url,
          authors: item.authors?.map(({ name }) => {
            return name;
          }),
          categories: item.tags,
          date: item.date_published || item.date_modified,
        };
      }),
    };
  }

  if (format === 'rdf') {
    return {
      title: feed.title,
      articles: (feed.items ?? []).map((item) => {
        return {
          title: item.title,
          html: item.content?.encoded || item.description,
          url: item.link,
          authors: item.dc?.creators,
          date: item.dc?.dates?.[0],
        };
      }),
    };
  }

  return {
    title: feed.title,
    articles: (feed.items ?? []).map((item) => {
      const { guid } = item;
      return {
        id: guid?.value,
        title: item.title,
        html: item.content?.encoded || item.description,
        url:
          item.link || (guid?.isPermaLink !== false ? guid?.value : undefined),
        authors:
          item.dc?.creators ??
          item.authors?.map((author) => {
            return typeof author === 'string'
              ? author
              : author.name || author.email;
          }),
        categories: item.categories?.map(({ name }) => {
          return name;
        }),
        date: item.pubDate || item.dc?.dates?.[0],
      };
    }),
  };
}

function parseText(text: string, feedUrl: string): ReturnType<typeof parse> {
  try {
    return parse(text);
  } catch (error) {
    const { origin, pathname } = new URL(feedUrl);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${origin}${pathname} isn't a feed: ${reason}`);
  }
}

function toArticle(raw: RawArticle, feedUrl: string): Article {
  const text = htmlToText(raw.html);
  const url = absoluteUrl(raw.url, feedUrl);
  const date = new Date(String(raw.date ?? ''));
  return {
    // Some feeds have neither ids nor links
    id: raw.id || url || hash(`${raw.title}\n${text}`),
    // Short posts, such as from Mastodon, have no title
    title: htmlToText(raw.title) || firstWords(text) || 'Untitled',
    text,
    url,
    authors: (raw.authors ?? []).filter(Boolean),
    categories: (raw.categories ?? []).filter(Boolean),
    publishedAt: Number.isNaN(date.getTime()) ? null : date,
  };
}

function absoluteUrl(url: string | undefined, feedUrl: string): string | null {
  if (!url || !URL.canParse(url, feedUrl)) {
    return null;
  }
  const absolute = new URL(url, feedUrl);
  // A feed is someone else's text, so a `javascript:` link must not get in
  return ['http:', 'https:'].includes(absolute.protocol) ? absolute.href : null;
}

function firstWords(text: string): string {
  const line = text.split('\n')[0];
  return line.length > 80 ? `${line.slice(0, 80).trimEnd()}…` : line;
}

export function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 32);
}
