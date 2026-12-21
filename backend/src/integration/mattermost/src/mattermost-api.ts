import { ApiClient } from '../../_base/http';
import { ChatPerson } from '../../_base/chat';

export const PAGE_SIZE = 200;
// A server never returns more changed posts than this, and doesn't say so
const MAX_CHANGED_POSTS = 1000;

export interface MattermostChannel {
  id: string;
  type: 'O' | 'P' | 'D' | 'G'; // Public, private, direct, group
  name: string;
  display_name: string;
  delete_at: number;
}

export interface MattermostPost {
  id: string;
  root_id: string; // Empty for a post that starts a thread
  user_id: string;
  message: string;
  original_id: string; // Set on the old text that an edit leaves behind
  type: string; // Empty for something a person wrote
  create_at: number;
  update_at: number; // Of a root, also when a reply is added or changed
  delete_at: number;
  reply_count: number;
  props?: { override_username?: string; attachments?: Attachment[] };
  metadata?: { files?: { name: string }[] };
}

interface Attachment {
  title?: string;
  text?: string;
  fallback?: string;
}

interface PostList {
  order: string[];
  posts: Record<string, MattermostPost>;
}

interface MattermostUser {
  id: string;
  username: string;
  email?: string;
  nickname?: string;
  first_name?: string;
  last_name?: string;
}

/** One page of the posts that start a thread, newest first. */
export async function listRootPosts(
  client: ApiClient,
  channelId: string,
  page: number,
): Promise<MattermostPost[]> {
  const list = await client.getJson<PostList>(`/channels/${channelId}/posts`, {
    page,
    per_page: PAGE_SIZE,
    collapsedThreads: 'true',
  });
  return inOrder(list);
}

/**
 * Posts and replies that were added, edited or deleted after a time. Null
 * when there are too many for the server to return.
 */
export async function listChangedPosts(
  client: ApiClient,
  channelId: string,
  since: number,
): Promise<MattermostPost[] | null> {
  const list = await client.getJson<PostList>(`/channels/${channelId}/posts`, {
    since,
  });
  const posts = Object.values(list.posts);
  return posts.length < MAX_CHANGED_POSTS ? posts : null;
}

/** A thread's posts, oldest first. */
export async function readThread(
  client: ApiClient,
  rootId: string,
): Promise<MattermostPost[]> {
  const list = await client.getJson<PostList>(`/posts/${rootId}/thread`);
  return Object.values(list.posts).sort((a, b) => {
    return a.create_at - b.create_at;
  });
}

export async function readPeople(
  client: ApiClient,
  userIds: string[],
): Promise<Map<string, ChatPerson>> {
  const people = new Map<string, ChatPerson>();
  const ids = [...new Set(userIds)];
  for (let start = 0; start < ids.length; start += PAGE_SIZE) {
    const response = await client.request('/users/ids', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ids.slice(start, start + PAGE_SIZE)),
    });
    ((await response.json()) as MattermostUser[]).forEach((user) => {
      const fullName = `${user.first_name ?? ''} ${user.last_name ?? ''}`;
      people.set(user.id, {
        name: fullName.trim() || user.nickname || user.username,
        username: user.username,
        email: user.email,
      });
    });
  }
  return people;
}

/** What a post says, with the names of its files. */
export function postText(post: MattermostPost): string {
  const attachments = (post.props?.attachments ?? []).map((attachment) => {
    const { title, text, fallback } = attachment;
    return [title, text].filter(Boolean).join('\n') || fallback;
  });
  const files = (post.metadata?.files ?? []).map((file) => {
    return file.name;
  });
  return [post.message, ...attachments, ...files].filter(Boolean).join('\n');
}

function inOrder(list: PostList): MattermostPost[] {
  return list.order.map((id) => {
    return list.posts[id];
  });
}
