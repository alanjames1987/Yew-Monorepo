import { CalDavIntegration, CalDavCalendarTask } from '../src/main';
import { ContentState } from '../../_base/main';

// A CalDAV service found the long way, like iCloud: the address given has
// no principal, /.well-known/caldav redirects to one, and the calendars are
// on another server. A real Radicale is tried in the README's steps.

const HOME = 'https://p42-caldav.example.net/1234/calendars/';

const event = (summary: string, extra = '') => {
  return `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${summary}\r\nSUMMARY:${summary}\r\nDTSTART;TZID=Europe/Paris:20261221T100000\r\nDTEND;TZID=Europe/Paris:20261221T110000\r\nORGANIZER;CN=Ada L:mailto:Ada@Example.com\r\nATTENDEE;CN=Bob:mailto:bob@example.com\r\n${extra}END:VEVENT\r\nEND:VCALENDAR`;
};

const ok = (href: string, prop: string) => {
  return `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${prop}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
};
const multistatus = (responses: string[], url?: string) => {
  const response = new Response(
    `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">${responses.join('')}</d:multistatus>`,
    { status: 207 },
  );
  // fetch() follows redirects; the final URL is where hrefs are relative to
  if (url) {
    Object.defineProperty(response, 'url', { value: url });
  }
  return response;
};

describe('CalDavIntegration', () => {
  let calendars: Record<
    string,
    { name: string; objects: Record<string, { etag: string; data: string }> }
  >;
  let requests: string[];
  let saved: Map<string, ContentState>;

  beforeEach(() => {
    calendars = {
      home: {
        name: 'Home',
        objects: {
          'a.ics': {
            etag: '"1"',
            data: event('Dentist', 'LOCATION:Main St\r\n'),
          },
        },
      },
      work: {
        name: 'Work',
        objects: { 'b.ics': { etag: '"2"', data: event('Standup') } },
      },
    };
    requests = [];
    saved = new Map();
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      const path = decodeURIComponent(url.pathname);
      const body = String(init.body);
      requests.push(`${init.method} ${url.origin}${path}`);
      expect(new Headers(init.headers).get('Authorization')).toBe(
        `Basic ${Buffer.from('ada@example.com:app-password').toString('base64')}`,
      );
      if (url.origin === 'https://caldav.example.com') {
        if (path === '/') {
          // No principal here
          return multistatus([
            ok('/', '<d:resourcetype><d:collection/></d:resourcetype>'),
          ]);
        }
        if (path === '/.well-known/caldav') {
          return multistatus(
            [
              ok(
                '/dav/',
                '<d:current-user-principal><d:href>/dav/principals/ada%40example.com/</d:href></d:current-user-principal>',
              ),
            ],
            'https://caldav.example.com/dav/',
          );
        }
        // Decoded once: a path encoded twice wouldn't match
        if (path === '/dav/principals/ada@example.com/') {
          return multistatus([
            ok(
              path,
              `<cal:calendar-home-set><d:href>${HOME}</d:href></cal:calendar-home-set>`,
            ),
          ]);
        }
      }
      const homePath = new URL(HOME).pathname;
      expect(url.origin).toBe('https://p42-caldav.example.net');
      if (path === homePath) {
        return multistatus(
          Object.entries(calendars).map(([slug, calendar]) => {
            return ok(
              `${homePath}${slug}/`,
              `<d:displayname>${calendar.name}</d:displayname><d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>`,
            );
          }),
        );
      }
      const slug = path.slice(homePath.length).split('/')[0];
      const calendar = calendars[slug];
      if (body.includes('calendar-multiget')) {
        return multistatus(
          Object.entries(calendar.objects)
            .filter(([name]) => {
              return body.includes(`${homePath}${slug}/${name}`);
            })
            .map(([name, object]) => {
              return ok(
                `${homePath}${slug}/${name}`,
                `<d:getetag>${object.etag}</d:getetag><cal:calendar-data>${object.data}</cal:calendar-data>`,
              );
            }),
        );
      }
      return multistatus(
        Object.entries(calendar.objects).map(([name, object]) => {
          return ok(
            `${homePath}${slug}/${name}`,
            `<d:getetag>${object.etag}</d:getetag>`,
          );
        }),
      );
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync(credentials: Record<string, unknown> = {}) {
    const outcomes: string[] = [];
    const queue = [new CalDavCalendarTask('start')];
    while (queue.length > 0) {
      const result = await new CalDavIntegration(
        {
          serverUrl: 'https://caldav.example.com',
          username: 'ada@example.com',
          password: 'app-password',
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
        outcomes.push(`${output.deleted ? 'removed' : 'saved'} ${output.id}`);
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
    return outcomes.sort();
  }

  it('finds the calendars through the principal, on the server they are on', async () => {
    await expect(sync()).resolves.toEqual([
      'saved caldav:/1234/calendars/home/a.ics',
      'saved caldav:/1234/calendars/work/b.ics',
    ]);
    expect(requests.slice(0, 4)).toEqual([
      'PROPFIND https://caldav.example.com/',
      'PROPFIND https://caldav.example.com/.well-known/caldav',
      'PROPFIND https://caldav.example.com/dav/principals/ada@example.com/',
      'PROPFIND https://p42-caldav.example.net/1234/calendars/',
    ]);
    expect(
      saved.get('caldav:/1234/calendars/home/a.ics').content,
    ).toMatchObject({
      title: 'Dentist',
      body: 'When: 2026-12-21 10:00 to 11:00 (Europe/Paris)\nLocation: Main St',
      source: 'https://caldav.example.com/',
      metadata: { calendarName: 'Home', etag: '"1"' },
      identities: [
        { value: 'ada@example.com', role: 'organizer' },
        { value: 'ada l', role: 'organizer' },
        { value: 'bob@example.com', role: 'participant' },
        { value: 'bob', role: 'participant' },
      ],
    });
  });

  it('reads only changed events and removes deleted ones and calendars', async () => {
    await sync();
    calendars.home.objects['a.ics'] = {
      etag: '"3"',
      data: event('Dentist (moved)'),
    };
    calendars.home.objects['c.ics'] = { etag: '"4"', data: event('Lunch') };
    delete calendars.work;

    await expect(sync()).resolves.toEqual([
      'removed caldav:/1234/calendars/work/b.ics',
      'saved caldav:/1234/calendars/home/a.ics',
      'saved caldav:/1234/calendars/home/c.ics',
    ]);
  });

  it('reads only the calendars named, and links results where asked', async () => {
    await expect(
      sync({ calendars: 'work', webUrl: 'https://www.icloud.com/calendar' }),
    ).resolves.toEqual(['saved caldav:/1234/calendars/work/b.ics']);
    expect(saved.get('caldav:/1234/calendars/work/b.ics').content.source).toBe(
      'https://www.icloud.com/calendar',
    );
    await expect(sync({ calendars: 'Nope' })).rejects.toThrow(
      "CalDAV has no calendar nope, or you can't see it",
    );
  });

  it('says so when the server has no calendars to find', async () => {
    const integration = new CalDavIntegration({
      serverUrl: 'https://caldav.example.com/nothing',
      username: 'ada@example.com',
      password: 'app-password',
    });
    jest.spyOn(global, 'fetch').mockImplementation(async () => {
      return new Response('Not found', { status: 404 });
    });

    await expect(
      integration.runTask(new CalDavCalendarTask('start')),
    ).rejects.toThrow("doesn't say where your calendars are");
  });
});
