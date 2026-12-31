/**
 * The integrations the live backend has, for the Integrations pages. Those
 * pages render on the server, so a backend release that adds or changes an
 * integration shows up here without rebuilding the website.
 */

// Read when the page renders, not when the site is built
const apiUrl = (process.env.CANKNOWPY_API_URL || 'https://api.canknowpy.com').replace(
  /\/+$/,
  '',
);
const docsUrl = (
  process.env.PUBLIC_DOCS_URL || 'https://docs.canknowpy.com'
).replace(/\/+$/, '');

// Enough to keep the API from seeing every visit, short enough that a release
// shows up soon
const CACHE_MS = 5 * 60 * 1000;

export interface Integration {
  domain: string;
  name: string;
  description: string;
  category: string;
  // More words its search matches, such as the vendor ("atlassian")
  keywords: string[];
  beta: boolean;
  enterprise: boolean;
  iconUrl: string;
  docsUrl: string;
}

export interface Category {
  id: string;
  label: string;
}

// In the order the filters show them. "testing" (Hello World) isn't listed.
export const CATEGORIES: Category[] = [
  { id: 'email', label: 'Email' },
  { id: 'calendar', label: 'Calendars' },
  { id: 'files', label: 'Files and Storage' },
  { id: 'issues', label: 'Issues and Projects' },
  { id: 'chat', label: 'Chat' },
  { id: 'notes', label: 'Notes and Docs' },
  { id: 'support', label: 'Customers and Support' },
  { id: 'media', label: 'Media' },
  { id: 'web', label: 'Web' },
];

// Docs pages whose name isn't the integration's domain
const DOCS_PAGES: Record<string, string> = {
  'nextcloud-calendar-password': 'nextcloud-calendar',
  'nextcloud-notes-password': 'nextcloud-notes',
  'nextcloud-talk-password': 'nextcloud-talk',
};

interface ApiIntegration {
  domain: string;
  name: string;
  description: string;
  category?: string;
  // Missing from a backend older than 2026.12.23.2
  keywords?: string[];
  edition?: string;
  notice?: { title: string; message?: string };
}

let cache: { at: number; integrations: Integration[] } | null = null;

/**
 * Every listed integration, A to Z. Throws only when the API can't be reached
 * and nothing was loaded before.
 */
export async function loadIntegrations(): Promise<Integration[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return cache.integrations;
  }
  try {
    const response = await fetch(`${apiUrl}/v1/integration?limit=100`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`The API answered ${response.status}`);
    }
    const body = (await response.json()) as { results: ApiIntegration[] };
    const known = new Set(
      CATEGORIES.map(({ id }) => {
        return id;
      }),
    );
    const integrations = body.results
      .filter((integration) => {
        return integration.category && known.has(integration.category);
      })
      .map((integration) => {
        return toIntegration(integration);
      })
      .sort((a, b) => {
        return a.name.localeCompare(b.name);
      });
    cache = { at: Date.now(), integrations };
    return integrations;
  } catch (error) {
    // Better a few minutes out of date than an error page
    if (cache) {
      return cache.integrations;
    }
    throw error;
  }
}

function toIntegration(integration: ApiIntegration): Integration {
  const page = DOCS_PAGES[integration.domain] ?? integration.domain;
  return {
    domain: integration.domain,
    name: integration.name,
    description: integration.description,
    category: integration.category as string,
    keywords: integration.keywords ?? [],
    beta: Boolean(integration.notice),
    enterprise: integration.edition === 'enterprise',
    iconUrl: `${apiUrl}/v1/integration/${encodeURIComponent(integration.domain)}/icon.png`,
    docsUrl: `${docsUrl}/homelab/integrations/${page}`,
  };
}

export function categoryLabel(id: string): string {
  return (
    CATEGORIES.find((category) => {
      return category.id === id;
    })?.label ?? id
  );
}
