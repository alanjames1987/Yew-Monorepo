// Every request runs in one organization, named in the address, never the
// body (Trello ejNdM3Ei). Tests written as `{ organizationId, ...fields }`
// keep that shape: this moves organizationId from the body to the address.
export function inOrganization(
  path: string,
  body?: object,
): { path: string; body?: object } {
  if (!body || !('organizationId' in body)) {
    return { path, body };
  }
  const { organizationId, ...rest } = body as Record<string, unknown>;
  if (organizationId === undefined || /[?&]organizationId=/.test(path)) {
    return { path, body: rest };
  }
  const separator = path.includes('?') ? '&' : '?';
  return {
    path: `${path}${separator}organizationId=${organizationId}`,
    body: rest,
  };
}
