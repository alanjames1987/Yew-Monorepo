// Astro 6+ content collections: config lives here (not src/content/config.ts)
// and every collection names a loader. The blog collection backs /blog; the
// team collection is only read by the archived pages (src/pages/_archive).
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// The blog at /blog (src/pages/blog). One Markdown/MDX file per post, named
// like a backend migration: <epoch ms>-<slug>.md (`date +%s%3N` for the
// timestamp). The timestamp keeps the folder in creation order and is
// stripped from the URL, so 1795936421648-announcing-yew-search.md is served
// at /blog/announcing-yew-search. The build fails on a file without the
// prefix. Posts with draft: true or a future publishDate are left off the
// site; publishDate, not the timestamp, decides the order on the page.
const BLOG_FILE_NAME = /^(\d{13})-([a-z0-9-]+)\.mdx?$/;

const blogCollection = defineCollection({
  loader: glob({
    pattern: '**/*.{md,mdx}',
    base: './src/content/blog',
    generateId: ({ entry }) => {
      const match = BLOG_FILE_NAME.exec(entry);
      if (!match) {
        throw new Error(
          `Blog post "${entry}" must be named <epoch ms>-<slug>.md, e.g. 1795936421648-announcing-yew-search.md`,
        );
      }
      return match[2];
    },
  }),
  schema: z.object({
    title: z.string(),
    publishDate: z.coerce.date(),
    description: z.string().optional(),
    author: z.string().default('Alan James'),
    draft: z.boolean().default(false),
  }),
});

const teamCollection = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/team' }),
  schema: z.object({
    draft: z.boolean(),
    name: z.string(),
    title: z.string(),
    avatar: z.object({
      src: z.string(),
      alt: z.string(),
    }),
    publishDate: z.string().transform(str => new Date(str)),
  }),
});

// 3. Export a single `collections` object to register your collection(s)
//    This key should match your collection directory name in "src/content"
export const collections = {
  'blog': blogCollection,
  'team': teamCollection,
};