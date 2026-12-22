import {
  NextcloudCalendarIntegration,
  NextcloudCalendarTask,
} from '../src/main';
import { ContentState } from '../../_base/main';

// A CalDAV server answering like Nextcloud's. A real one is tried in the
// README's steps.

const HOME = '/cloud/remote.php/dav/calendars/ada/';

interface FakeCalendar {
  name: string;
  components: string[];
  objects: Record<string, { etag: string; data: string }>;
}

const event = (summary: string, extra = '') => {
  return `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${summary}\r\nSUMMARY:${summary}\r\nDTSTART:20261221T100000Z\r\nDTEND:20261221T110000Z\r\n${extra}END:VEVENT\r\nEND:VCALENDAR`;
};

const ok = (href: string, prop: string) => {
  return `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${prop}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
};
const multistatus = (responses: string[]) => {
  return new Response(
    `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">${responses.join('')}</d:multistatus>`,
    { status: 207 },
  );
};

describe('NextcloudCalendarIntegration', () => {
  let calendars: Record<string, FakeCalendar>;
  let saved: Map<string, ContentState>;
  let multigets: string[];

  beforeEach(() => {
    calendars = {
      personal: {
        name: 'Personal',
        components: ['VEVENT'],
        objects: {
          'a.ics': {
            etag: '"1"',
            data: event('Dentist', 'LOCATION:Main St\r\n'),
          },
          'b c.ics': { etag: '"2"', data: event('Team lunch') },
        },
      },
      tasks: {
        name: 'Tasks',
        components: ['VTODO'],
        objects: { 't.ics': { etag: '"3"', data: 'BEGIN:VTODO\r\nEND:VTODO' } },
      },
    };
    saved = new Map();
    multigets = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      const path = decodeURIComponent(url.pathname);
      const body = String(init.body);
      expect(url.origin).toBe('https://example.com');
      if (path === HOME) {
        return multistatus([
          ok(HOME, '<d:resourcetype><d:collection/></d:resourcetype>'),
          ...Object.entries(calendars).map(([slug, calendar]) => {
            return ok(
              `${HOME}${slug}/`,
              `<d:displayname>${calendar.name}</d:displayname><d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><cal:supported-calendar-component-set>${calendar.components
                .map((name) => {
                  return `<cal:comp name="${name}"/>`;
                })
                .join('')}</cal:supported-calendar-component-set>`,
            );
          }),
          ok(
            `${HOME}inbox/`,
            '<d:resourcetype><d:collection/><cal:schedule-inbox/></d:resourcetype>',
          ),
        ]);
      }
      const slug = path.slice(HOME.length).split('/')[0];
      const calendar = calendars[slug];
      if (body.includes('<c:calendar-query')) {
        // Only what the VEVENT filter matches, like the real one
        expect(body).toContain('<c:comp-filter name="VEVENT"/>');
        return multistatus([
          ...Object.entries(calendar.objects)
            .filter(([, object]) => {
              return object.data.includes('BEGIN:VEVENT');
            })
            .map(([name, object]) => {
              return ok(
                `${HOME}${slug}/${encodeURIComponent(name)}`,
                `<d:getetag>${object.etag}</d:getetag>`,
              );
            }),
        ]);
      }
      multigets.push(slug);
      const hrefs = [...body.matchAll(/<d:href>([^<]+)<\/d:href>/g)].map(
        (match) => {
          return decodeURIComponent(match[1]);
        },
      );
      return multistatus(
        hrefs
          .filter((href) => {
            return calendar.objects[href.split('/').pop()];
          })
          .map((href) => {
            const object = calendar.objects[href.split('/').pop()];
            return ok(
              encodeURI(href),
              `<d:getetag>${object.etag}</d:getetag><cal:calendar-data>${object.data.replace(/&/g, '&amp;')}</cal:calendar-data>`,
            );
          }),
      );
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync(credentials: Record<string, string> = {}) {
    const outcomes: string[] = [];
    const queue = [new NextcloudCalendarTask('start')];
    while (queue.length > 0) {
      const result = await new NextcloudCalendarIntegration(
        {
          serverUrl: 'https://example.com/cloud',
          username: 'ada',
          appPassword: 'pass',
          ...credentials,
        },
        undefined,
        undefined,
        'user-integration-1',
        undefined,
        async (ids) => {
          return new Map(
            [...saved].filter(([id]) => {
              return ids.includes(id);
            }),
          );
        },
        undefined,
        async (prefix) => {
          return new Set(
            [...saved.keys()].filter((id) => {
              return id.startsWith(prefix);
            }),
          );
        },
      ).runTask(queue.shift());
      queue.push(...result.tasks);
      result.output.forEach((output) => {
        outcomes.push(
          `${output.deleted ? 'removed' : 'saved'} ${output.id.slice(HOME.length + 19)}`,
        );
        if (output.deleted) {
          saved.delete(output.id);
          return;
        }
        saved.set(output.id, {
          externalId: output.id,
          externalTimestamp: output.timestamp,
          createdAt: null,
          content: { ...output.content },
        });
      });
    }
    return outcomes;
  }

  it('indexes events of calendars that hold them', async () => {
    await expect(sync()).resolves.toEqual([
      'saved personal/a.ics',
      'saved personal/b c.ics',
    ]);

    expect(
      saved.get(`nextcloud-calendar:${HOME}personal/a.ics`).content,
    ).toMatchObject({
      title: 'Dentist',
      body: 'When: 2026-12-21 10:00 to 11:00 (UTC)\nLocation: Main St',
      source:
        'https://example.com/cloud/index.php/apps/calendar/timeGridDay/2026-12-21',
      metadata: { calendarName: 'Personal', etag: '"1"' },
    });
  });

  it('reads changed events and removes deleted events and calendars', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    calendars.personal.objects['a.ics'] = {
      etag: '"4"',
      data: event('Dentist, moved'),
    };
    delete calendars.personal.objects['b c.ics'];
    await expect(sync()).resolves.toEqual([
      'removed personal/b c.ics',
      'saved personal/a.ics',
    ]);

    delete calendars.personal;
    await expect(sync()).resolves.toEqual(['removed personal/a.ics']);
  });

  it('never reads the to-dos of a calendar that holds events too', async () => {
    calendars.personal.objects['t.ics'] = {
      etag: '"6"',
      data: 'BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nSUMMARY:Buy milk\r\nEND:VTODO\r\nEND:VCALENDAR',
    };
    await sync();
    multigets = [];

    await expect(sync()).resolves.toEqual([]);
    expect(multigets).toEqual([]);
  });

  it('indexes only the chosen calendars, and fails for a missing one', async () => {
    calendars.work = {
      name: 'Work',
      components: ['VEVENT', 'VTODO'],
      objects: { 'w.ics': { etag: '"5"', data: event('Standup') } },
    };

    await expect(sync({ calendars: ' work ' })).resolves.toEqual([
      'saved work/w.ics',
    ]);
    await expect(sync({ calendars: 'Holidays' })).rejects.toThrow(
      'Nextcloud has no calendar holidays',
    );
  });
});
