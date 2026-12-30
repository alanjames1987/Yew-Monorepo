import { XMLParser } from 'fast-xml-parser';

import { ApiClient } from './http';

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  // Names and etags stay text, even when they look like numbers
  parseTagValue: false,
  // Each response and propstat as a list, however many there are
  isArray: (name) => {
    return ['response', 'propstat', 'comp'].includes(name);
  },
});

export interface Calendar {
  href: string;
  name: string;
}

export interface CalendarObject {
  href: string;
  etag: string;
  data?: string;
}

interface DavResponse {
  href: string;
  propstat?: { prop: Record<string, unknown>; status: string }[];
}

/**
 * Where the user's calendars live (RFC 6764): the principal of the given
 * address, or of /.well-known/caldav, then its calendar-home-set. The home
 * can be on another server (iCloud), so it comes as a full URL.
 */
export async function findCalendarHome(
  client: ApiClient,
  startPath: string,
): Promise<string> {
  for (const path of [startPath, '/.well-known/caldav']) {
    const found = await homeFrom(client, path).catch(() => {
      return null;
    });
    if (found) {
      return found;
    }
  }
  throw new Error(
    `${client.baseUrl}${startPath} doesn't say where your calendars are. Check the CalDAV address.`,
  );
}

async function homeFrom(
  client: ApiClient,
  path: string,
): Promise<string | null> {
  const props = '<d:current-user-principal/><c:calendar-home-set/>';
  const start = await propfindAt(client, path, props);
  const home = hrefIn(start.prop['calendar-home-set']);
  if (home) {
    return new URL(home, start.url).toString();
  }
  const principal = hrefIn(start.prop['current-user-principal']);
  if (!principal) {
    return null;
  }
  const principalUrl = new URL(principal, start.url);
  const found = await propfindAt(
    new ApiClient(client.service, principalUrl.origin, client.headers),
    decodeHref(principalUrl.pathname),
    '<c:calendar-home-set/>',
  );
  const homeHref = hrefIn(found.prop['calendar-home-set']);
  return homeHref ? new URL(homeHref, found.url).toString() : null;
}

/** One resource's properties, and the URL that answered after redirects. */
async function propfindAt(
  client: ApiClient,
  path: string,
  props: string,
): Promise<{ url: string; prop: Record<string, unknown> }> {
  const response = await client.request(encodeHref(path), {
    method: 'PROPFIND',
    headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
    body:
      '<?xml version="1.0" encoding="utf-8"?>' +
      '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">' +
      `<d:prop>${props}</d:prop></d:propfind>`,
  });
  const xml = parser.parse(await response.text()) as {
    multistatus?: { response?: DavResponse[] };
  };
  const first = xml.multistatus?.response?.[0];
  return {
    url: response.url || `${client.baseUrl}${encodeHref(path)}`,
    prop: first ? foundProp(first) : {},
  };
}

function hrefIn(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const href = (value as { href?: unknown }).href;
  const text = textOf(Array.isArray(href) ? href[0] : href).trim();
  return text || null;
}

/** The user's calendars that hold events, shared ones included. */
export async function listCalendars(
  client: ApiClient,
  homePath: string,
): Promise<Calendar[]> {
  const responses = await propfind(
    client,
    homePath,
    1,
    '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/>',
  );
  return responses
    .map((response) => {
      const prop = foundProp(response);
      const types = (prop.resourcetype ?? {}) as Record<string, unknown>;
      const components = (
        (prop['supported-calendar-component-set'] ?? {}) as {
          comp?: { name: string }[];
        }
      ).comp;
      const holdsEvents =
        !components ||
        components.some(({ name }) => {
          return name === 'VEVENT';
        });
      if (!('calendar' in types) || !holdsEvents) {
        return null;
      }
      return {
        href: response.href,
        name: textOf(prop.displayname) || lastSegment(response.href),
      };
    })
    .filter((calendar): calendar is Calendar => {
      return calendar !== null;
    });
}

/** Every event in a calendar, with its etag but not its content. */
export async function listObjects(
  client: ApiClient,
  calendarHref: string,
): Promise<CalendarObject[]> {
  // Only events: a calendar can hold to-dos too, which are never saved, so
  // listing them would read them again on every sync
  const responses = await davRequest(
    client,
    'REPORT',
    calendarHref,
    1,
    '<?xml version="1.0" encoding="utf-8"?>' +
      '<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">' +
      '<d:prop><d:getetag/></d:prop>' +
      '<c:filter><c:comp-filter name="VCALENDAR">' +
      '<c:comp-filter name="VEVENT"/>' +
      '</c:comp-filter></c:filter>' +
      '</c:calendar-query>',
  );
  return responses
    .filter((response) => {
      return response.href.endsWith('.ics');
    })
    .map((response) => {
      return {
        href: response.href,
        etag: textOf(foundProp(response).getetag),
      };
    });
}

/** The given events' content. Ones that are gone are left out. */
export async function readObjects(
  client: ApiClient,
  calendarHref: string,
  hrefs: string[],
): Promise<CalendarObject[]> {
  const body =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">' +
    '<d:prop><d:getetag/><c:calendar-data/></d:prop>' +
    hrefs
      .map((href) => {
        return `<d:href>${escapeXml(href)}</d:href>`;
      })
      .join('') +
    '</c:calendar-multiget>';
  const responses = await davRequest(client, 'REPORT', calendarHref, 1, body);
  return responses
    .map((response) => {
      const prop = foundProp(response);
      return {
        href: response.href,
        etag: textOf(prop.getetag),
        data: textOf(prop['calendar-data']),
      };
    })
    .filter((object) => {
      return object.data;
    });
}

function propfind(
  client: ApiClient,
  path: string,
  depth: number,
  props: string,
): Promise<DavResponse[]> {
  return davRequest(
    client,
    'PROPFIND',
    path,
    depth,
    '<?xml version="1.0" encoding="utf-8"?>' +
      '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">' +
      `<d:prop>${props}</d:prop></d:propfind>`,
  );
}

async function davRequest(
  client: ApiClient,
  method: string,
  path: string,
  depth: number,
  body: string,
): Promise<DavResponse[]> {
  const response = await client.request(encodeHref(path), {
    method,
    headers: {
      Depth: String(depth),
      'Content-Type': 'application/xml; charset=utf-8',
    },
    body,
  });
  const xml = parser.parse(await response.text()) as {
    multistatus?: { response?: DavResponse[] };
  };
  return (xml.multistatus?.response ?? []).map((item) => {
    return { ...item, href: decodeHref(String(item.href)) };
  });
}

/** The properties the server had; missing ones come in a 404 propstat. */
function foundProp(response: DavResponse): Record<string, unknown> {
  const found = (response.propstat ?? []).find(({ status }) => {
    return / 200 /.test(String(status));
  });
  return found?.prop ?? {};
}

function textOf(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'object') {
    return String((value as { '#text'?: unknown })['#text'] ?? '');
  }
  return String(value);
}

// Servers send the same path encoded in different ways, so they're compared
// decoded
function decodeHref(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

export function encodeHref(href: string): string {
  return href.split('/').map(encodeURIComponent).join('/');
}

function lastSegment(href: string): string {
  return href.replace(/\/$/, '').split('/').pop() ?? href;
}

function escapeXml(value: string): string {
  return encodeHref(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
