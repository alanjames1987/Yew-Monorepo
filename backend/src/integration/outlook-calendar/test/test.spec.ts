import {
  OutlookCalendarIntegration,
  OutlookCalendarTask,
  OutlookEvent,
} from '../src/main';
import { ContentState } from '../../_base/main';

// A calendar answering like Microsoft Graph's API reference for
// calendarView/delta: times in UTC, deletions as @removed, and delta links
// that keep the window they were made for

const GRAPH = 'https://graph.microsoft.com/v1.0';
const NOW = new Date('2026-12-30T12:00:00Z');

const event = (
  id: string,
  subject: string,
  start: string,
  extra: Partial<OutlookEvent> = {},
): OutlookEvent => {
  return {
    id,
    subject,
    changeKey: 'k1',
    body: {
      contentType: 'html',
      content: `<p>Agenda for <b>${subject}</b></p>`,
    },
    start: { dateTime: `${start}.0000000`, timeZone: 'UTC' },
    end: {
      dateTime: `${start.slice(0, 11)}${String(Number(start.slice(11, 13)) + 1).padStart(2, '0')}${start.slice(13)}.0000000`,
      timeZone: 'UTC',
    },
    originalStartTimeZone: 'Eastern Standard Time',
    isAllDay: false,
    isCancelled: false,
    location: { displayName: 'Room 4' },
    organizer: { emailAddress: { name: 'Ada L', address: 'Ada@Example.com' } },
    attendees: [
      { emailAddress: { name: 'Ada L', address: 'ada@example.com' } },
      { emailAddress: { name: 'Bob', address: 'bob@example.com' } },
    ],
    webLink: `https://outlook.office365.com/owa/?itemid=${id}`,
    lastModifiedDateTime: '2026-12-20T10:00:00Z',
    type: 'singleInstance',
    ...extra,
  };
};

describe('OutlookCalendarIntegration', () => {
  let events: OutlookEvent[];
  let changes: OutlookEvent[] | null;
  let expired: boolean;
  let windows: string[];
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    events = [
      event('e1', 'Budget review', '2026-12-21T15:00:00'),
      event('e2', 'Launch planning', '2027-01-05T14:00:00'),
      event('e3', 'Offsite', '2027-02-01T00:00:00', {
        isAllDay: true,
        end: { dateTime: '2027-02-03T00:00:00.0000000', timeZone: 'UTC' },
      }),
    ];
    changes = null;
    expired = false;
    windows = [];
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe('/v1.0/me/calendarView/delta');
      expect(new Headers(init.headers).get('Prefer')).toBe(
        'odata.maxpagesize=100',
      );
      const token = url.searchParams.get('$deltatoken');
      if (token && expired) {
        return Response.json(
          { error: { code: 'syncStateNotFound' } },
          { status: 410 },
        );
      }
      // The window lives in the token after the first call
      const window =
        token ??
        `${url.searchParams.get('startDateTime')}/${url.searchParams.get('endDateTime')}`;
      if (!token && !url.searchParams.get('page')) {
        windows.push(window);
      }
      const [from, to] = window.split('/');
      const inWindow = (item: OutlookEvent) => {
        const start = `${item.start.dateTime.slice(0, 19)}Z`;
        return start >= from && start < to;
      };
      const items = token ? (changes ?? []) : events.filter(inWindow);
      // Two events a page
      const page = Number(url.searchParams.get('page') ?? 0);
      const more = (page + 1) * 2 < items.length;
      const base = token
        ? `${GRAPH}/me/calendarView/delta?$deltatoken=${encodeURIComponent(window)}`
        : `${GRAPH}/me/calendarView/delta?startDateTime=${from}&endDateTime=${to}`;
      return Response.json({
        value: items.slice(page * 2, page * 2 + 2),
        ...(more
          ? { '@odata.nextLink': `${base}&page=${page + 1}` }
          : {
              '@odata.deltaLink': `${GRAPH}/me/calendarView/delta?$deltatoken=${encodeURIComponent(window)}`,
            }),
      });
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function sync(config: Record<string, unknown> = {}) {
    const outcomes: string[] = [];
    const queue = [new OutlookCalendarTask('start')];
    while (queue.length > 0) {
      const result = await new OutlookCalendarIntegration(
        {
          accessToken: 'token',
          refreshToken: 'refresh',
          __syncState: { ...syncState },
          __config: config,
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
      Object.assign(syncState, result.syncState ?? {});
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

  it('indexes the events from ten years back to the days ahead, page by page', async () => {
    await expect(sync()).resolves.toEqual([
      'saved outlook-calendar:e1',
      'saved outlook-calendar:e2',
      'saved outlook-calendar:e3',
    ]);
    // 180 days ahead, plus 30 so the window moves about once a month
    expect(windows).toEqual(['2017-01-01T00:00:00Z/2027-07-28T00:00:00Z']);
    expect(syncState).toMatchObject({
      windowStart: '2017-01-01',
      windowEnd: '2027-07-28',
    });
    expect(syncState.deltaLink).toContain('$deltatoken=');
  });

  it('writes the time in the zone the event was made in', async () => {
    await sync();

    expect(saved.get('outlook-calendar:e1').content).toMatchObject({
      title: 'Budget review',
      body: 'When: 2026-12-21 10:00 to 11:00 (America/New_York)\nLocation: Room 4\nAgenda for Budget review',
      source: 'https://outlook.office365.com/owa/?itemid=e1',
      metadata: {
        start: '2026-12-21T15:00:00.000Z',
        end: '2026-12-21T16:00:00.000Z',
        allDay: false,
        organizer: 'Ada L <Ada@Example.com>',
        attendees: 'Bob <bob@example.com>',
        changeKey: 'k1',
      },
      identities: [
        { value: 'ada@example.com', role: 'organizer' },
        { value: 'ada l', role: 'organizer' },
        { value: 'bob@example.com', role: 'participant' },
        { value: 'bob', role: 'participant' },
      ],
    });
    expect(saved.get('outlook-calendar:e3').content.body).toBe(
      'When: 2027-02-01 to 2027-02-02, all day\nLocation: Room 4\nAgenda for Offsite',
    );
  });

  it('applies the changes a delta link reports, treating cancelled meetings as deleted', async () => {
    await sync();
    changes = [
      event('e1', 'Budget review (moved)', '2026-12-22T15:00:00', {
        changeKey: 'k2',
      }),
      { id: 'e2', '@removed': { reason: 'deleted' } },
      event('e3', 'Offsite', '2027-02-01T00:00:00', { isCancelled: true }),
      // Graph also reports events it never sent, outside the window
      { id: 'e9', '@removed': { reason: 'deleted' } },
    ];

    await expect(sync()).resolves.toEqual([
      'removed outlook-calendar:e2',
      'removed outlook-calendar:e3',
      'saved outlook-calendar:e1',
    ]);
    expect(saved.get('outlook-calendar:e1').content.title).toBe(
      'Budget review (moved)',
    );
  });

  it('reads the last changes, then lists a later window once the days ahead pass its end', async () => {
    await sync();
    events.push(event('e4', 'Summer party', '2027-07-20T18:00:00'));
    events.push(event('e5', 'Autumn plan', '2027-08-20T18:00:00'));
    changes = [{ id: 'e2', '@removed': { reason: 'deleted' } }];
    // A month and a bit later, 180 days ahead is past the window's end
    jest.setSystemTime(new Date('2027-02-05T12:00:00Z'));
    events = events.filter(({ id }) => id !== 'e2');

    await expect(sync()).resolves.toEqual([
      'removed outlook-calendar:e2',
      // New since the window was made, and inside both
      'saved outlook-calendar:e4',
      // Only inside the later window
      'saved outlook-calendar:e5',
    ]);
    expect(windows).toEqual([
      '2017-01-01T00:00:00Z/2027-07-28T00:00:00Z',
      '2017-01-01T00:00:00Z/2027-09-03T00:00:00Z',
    ]);
    expect(syncState.windowEnd).toBe('2027-09-03');
  });

  it('lists the calendar again when its delta link has expired, saving only changes', async () => {
    await sync();
    expired = true;
    events[1] = event('e2', 'Launch planning v2', '2027-01-05T14:00:00', {
      changeKey: 'k2',
    });

    await expect(sync()).resolves.toEqual(['saved outlook-calendar:e2']);
    expect(syncState.deltaLink).toContain('$deltatoken=');
  });

  it('reaches as far ahead as the config says', async () => {
    await sync({ maxFutureDays: 10 });

    expect(windows).toEqual(['2017-01-01T00:00:00Z/2027-02-08T00:00:00Z']);
  });
});
