// Astro 6+ content collections: config lives here (not src/content/config.ts)
// and every collection names a loader. The blog collection backs /blog; the
// team collection is only read by the archived pages (src/pages/_archive).
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// The blog at /blog (src/pages/blog). One Markdown/MDX file per post; the
// file name is the URL slug. Posts with draft: true or a future publishDate
// are left off the site.
const blogCollection = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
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