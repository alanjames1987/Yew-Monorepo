import { OAuthProvider } from './oauth';

/** Microsoft Graph, which Outlook and Teams read through. */
export const GRAPH_URL = 'https://graph.microsoft.com/v1.0';

/**
 * Microsoft's sign-in for an app registered in Microsoft Entra ID. Most apps
 * are registered for one organization, whose tenant ID then goes in the
 * integration's configuration; "common" serves the rest.
 */
export function microsoftProvider(
  name: string,
  scopes: string[],
): OAuthProvider {
  return {
    name,
    authorizeUrl:
      'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token',
    // offline_access is how Microsoft is asked for a refresh token
    scopes: ['offline_access', 'User.Read', ...scopes],
  };
}

/** A page of a Graph list, which links to the next page or the delta. */
export interface GraphPage<T> {
  value: T[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
}
