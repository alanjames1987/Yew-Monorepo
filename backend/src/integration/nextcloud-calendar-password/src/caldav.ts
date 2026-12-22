import { XMLParser } from 'fast-xml-parser';

import { ApiClient } from '../../_base/http';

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
