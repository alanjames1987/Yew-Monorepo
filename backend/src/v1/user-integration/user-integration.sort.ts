// Sorting and searching for GET /v1/user-integration. Only these keys reach
// SQL: the DTO refuses any other sortKey with a 400, and the service maps the
// key to a fixed expression, so request text never becomes part of a query.

export const USER_INTEGRATION_SORT_KEYS = [
  'name',
  'integrationDomain',
  'createdAt',
  'updatedAt',
  'lastSyncAt',
] as const;
export type UserIntegrationSortKey =
  (typeof USER_INTEGRATION_SORT_KEYS)[number];

export function isUserIntegrationSortKey(
  key: string | undefined,
): key is UserIntegrationSortKey {
  return (USER_INTEGRATION_SORT_KEYS as readonly string[]).includes(key ?? '');
}

/** `text` for an ILIKE pattern, with its own %, _ and \ matched literally. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}
