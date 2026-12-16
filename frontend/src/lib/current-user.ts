import { apiRequest, type ApiOne } from '$lib/resource';

// The signed-in user's id, or null if it can't be read
export async function currentUserId(): Promise<string | null> {
  try {
    return (await apiRequest<ApiOne<{ id: string }>>('user/me')).result.id;
  } catch {
    return null;
  }
}
