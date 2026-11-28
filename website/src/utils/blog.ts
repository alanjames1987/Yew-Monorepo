import { getCollection } from "astro:content";

// Published posts, newest first: not drafts, and not dated in the future.
export async function getPublishedPosts() {
  const now = new Date();
  const posts = await getCollection(
    "blog",
    ({ data }) => !data.draft && data.publishDate <= now,
  );
  return posts.sort(
    (a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf(),
  );
}
