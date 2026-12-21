import { ApiClient, normalizeBaseUrl } from './http';
import { IntegrationCredentials, stringValue } from './main';

/**
 * A client for Atlassian Cloud (Jira, Confluence), signed in with an email
 * address and an API token.
 */
export function atlassianClient(
  service: string,
  credentials: IntegrationCredentials,
  apiPath: string,
): { client: ApiClient; siteUrl: string } {
  const siteUrl = normalizeBaseUrl(
    (stringValue(credentials.siteUrl) ?? '').replace(/\/(wiki|jira)\/?.*$/, ''),
  ).replace(/^http:/, 'https:');
  const email = (stringValue(credentials.email) ?? '').trim();
  const token = (stringValue(credentials.apiToken) ?? '').trim();
  const login = Buffer.from(`${email}:${token}`).toString('base64');
  return {
    client: new ApiClient(service, `${siteUrl}${apiPath}`, {
      Authorization: `Basic ${login}`,
      Accept: 'application/json',
    }),
    siteUrl,
  };
}
