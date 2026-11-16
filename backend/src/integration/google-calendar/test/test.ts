// Unit tests for the Google Calendar integration. The Google API is never
// called - `googleapis` is replaced with jest.mock so events.list and the
// OAuth2 client return canned responses. Runs in the backend suite via
// test.spec.ts (the backend's jest only picks up *.spec.ts files).

const mockEventsList = jest.fn();
const mockSetCredentials = jest.fn();
const mockGenerateAuthUrl = jest.fn();
const mockGetToken = jest.fn();
const mockRefreshAccessToken = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: jest.fn().mockImplementation(() => ({
        setCredentials: mockSetCredentials,
        generateAuthUrl: mockGenerateAuthUrl,
        getToken: mockGetToken,
        refreshAccessToken: mockRefreshAccessToken,
      })),
    },
    calendar: jest.fn().mockImplementation(() => ({
      events: { list: mockEventsList },
    })),
  },
}));

jest.mock('../../../common/config/secrets', () => ({
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
}));

import {
  GoogleCalendarIntegration,
  GoogleCalendarAuthCredentials,
  GoogleCalendarTask,
  GoogleCalendarTaskPayload,
  integration,
} from '../src/main';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-03-01T00:00:00.000Z');
const daysFromNow = (days: number) =>
  new Date(NOW.getTime() + days * DAY_MS).toISOString();
const DEFAULT_TIME_MAX = daysFromNow(180);
const WINDOW_END = daysFromNow(170);

const credentials = () =>
  new GoogleCalendarAuthCredentials({
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
  });

const unauthorizedError = () => {
  const error: any = new Error('Invalid Credentials');
  error.code = 401;
  return error;
};

// Same shape PollingProcessor builds: credentials plus __config/__syncState
const makeCalendar = (
  options: {
    config?: Record<string, any>;
    syncState?: Record<string, any>;
    credentialService?: any;
    contentExists?: any;
    withManifest?: boolean;
  } = {},
) =>
  new GoogleCalendarIntegration(
    {
      ...credentials(),
      __config: options.config || {},
      __syncState: options.syncState || {},
    } as any,
    options.contentExists,
    options.credentialService,
    options.credentialService ? 'user-integration-1' : undefined,
    undefined,
    undefined,
    options.withManifest === false ? undefined : integration().manifest,
  );

// A credentialService that just runs the refresh callback, like the real
// one does once it holds the lock
const refreshingCredentialService = () => ({
  getOAuthCredentials: jest.fn(
    async (_id: string, refresh: (creds: any) => Promise<any>) =>
      refresh(credentials()),
  ),
});

const startTask = () =>
  new GoogleCalendarTask('start', new GoogleCalendarTaskPayload({}));

const timedEvent = (overrides: Record<string, any> = {}) => ({
  id: 'evt1',
  iCalUID: 'evt1@google.com',
  status: 'confirmed',
  htmlLink: 'https://www.google.com/calendar/event?eid=evt1',
  created: '2026-02-01T10:00:00.000Z',
  updated: '2026-02-20T15:30:00.000Z',
  summary: 'Dentist appointment',
  description: '<p>Bring the <b>insurance</b> card &amp; ID</p>',
  location: '123 Main St',
  start: {
    dateTime: '2026-03-03T14:00:00-08:00',
    timeZone: 'America/Los_Angeles',
  },
  end: {
    dateTime: '2026-03-03T15:00:00-08:00',
    timeZone: 'America/Los_Angeles',
  },
  organizer: { email: 'alan@example.com', displayName: 'Alan James' },
  creator: { email: 'alan@example.com' },
  attendees: [
    {
      email: 'dr.smith@example.com',
      displayName: 'Dr Smith',
      responseStatus: 'accepted',
    },
  ],
  eventType: 'default',
  ...overrides,
});

const listResponse = (
  items: any[],
  extra: Record<string, any> = {},
): { data: Record<string, any> } => ({
  data: { items, timeZone: 'America/New_York', ...extra },
});

describe('Google Calendar Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('registration', () => {
    it('exports the manifest and integration class', () => {
      const registered = integration();
      expect(registered.Integration).toBe(GoogleCalendarIntegration);
      expect(registered.manifest.domain).toBe('google-calendar');
      expect(registered.manifest.authType).toBe('oauth');
      expect(
        Object.keys(registered.manifest.credentials).length,
      ).toBeGreaterThan(0);
      expect(registered.manifest.config.maxFutureDays.default).toBe(180);
    });
  });

  describe('OAuth static methods', () => {
    it('requests offline access with the read-only events scope', () => {
      mockGenerateAuthUrl.mockReturnValue('https://accounts.google.com/auth');

      const url = GoogleCalendarIntegration.generateAuthorizationUrl(
        'http://localhost:3000/v1/user-integration/oauth/google-calendar/callback',
        'state-123',
        { clientId: 'test-client-id', clientSecret: 'test-client-secret' },
      );

      expect(url).toBe('https://accounts.google.com/auth');
      expect(mockGenerateAuthUrl).toHaveBeenCalledWith({
        access_type: 'offline',
        prompt: 'consent',
        scope: ['https://www.googleapis.com/auth/calendar.events.readonly'],
        state: 'state-123',
      });
    });

    it('throws when the integration is not configured', () => {
      expect(() =>
        GoogleCalendarIntegration.generateAuthorizationUrl(
          'http://localhost/callback',
          'state-123',
          {},
        ),
      ).toThrow('not configured');
    });

    it('exchanges a code for tokens', async () => {
      mockGetToken.mockResolvedValue({
        tokens: { access_token: 'a', refresh_token: 'r' },
      });

      const tokens = await GoogleCalendarIntegration.exchangeCodeForTokens(
        'code-1',
        'http://localhost/callback',
        { clientId: 'test-client-id', clientSecret: 'test-client-secret' },
      );

      expect(mockGetToken).toHaveBeenCalledWith('code-1');
      expect(tokens).toEqual({ access_token: 'a', refresh_token: 'r' });
    });

    it('validates tokens into credentials (tokens only, no client creds)', () => {
      const validated = GoogleCalendarIntegration.validateTokens({
        access_token: 'a',
        refresh_token: 'r',
      });

      expect(validated).toEqual({
        accessToken: 'a',
        refreshToken: 'r',
      });
    });

    it('rejects tokens without a refresh token', () => {
      expect(() =>
        GoogleCalendarIntegration.validateTokens({ access_token: 'a' }),
      ).toThrow('Missing refresh_token');
    });
  });

  describe('full sync (no stored sync token)', () => {
    it('lists every past event and expands recurring events up to the cutoff', async () => {
      mockEventsList.mockResolvedValue(listResponse([timedEvent()]));

      await makeCalendar().runTask(startTask());

      expect(mockEventsList).toHaveBeenCalledTimes(1);
      expect(mockEventsList.mock.calls[0][0]).toEqual({
        calendarId: 'primary',
        maxResults: 2500,
        singleEvents: true,
        timeMax: DEFAULT_TIME_MAX,
      });
    });

    it('uses maxFutureDays from config for the cutoff', async () => {
      mockEventsList.mockResolvedValue(listResponse([]));

      await makeCalendar({ config: { maxFutureDays: 30 } }).runTask(
        startTask(),
      );

      expect(mockEventsList.mock.calls[0][0].timeMax).toBe(daysFromNow(30));
    });

    it.each([['abc'], [0], [-5], [2.5], ['']])(
      'falls back to the manifest default for maxFutureDays %p',
      async (value) => {
        mockEventsList.mockResolvedValue(listResponse([]));

        await makeCalendar({ config: { maxFutureDays: value } }).runTask(
          startTask(),
        );

        expect(mockEventsList.mock.calls[0][0].timeMax).toBe(DEFAULT_TIME_MAX);
      },
    );

    it('falls back to 180 days with no manifest at all', async () => {
      mockEventsList.mockResolvedValue(listResponse([]));

      await makeCalendar({ withManifest: false }).runTask(startTask());

      expect(mockEventsList.mock.calls[0][0].timeMax).toBe(DEFAULT_TIME_MAX);
    });

    it('does a full sync when a sync token is stored without a windowEnd', async () => {
      mockEventsList.mockResolvedValue(listResponse([]));

      await makeCalendar({ syncState: { syncToken: 'tok' } }).runTask(
        startTask(),
      );

      expect(mockEventsList.mock.calls[0][0]).not.toHaveProperty('syncToken');
      expect(mockEventsList.mock.calls[0][0].timeMax).toBe(DEFAULT_TIME_MAX);
    });

    it('emits one output per event matching the polling contract', async () => {
      mockEventsList.mockResolvedValue(listResponse([timedEvent()]));
      const contentExists = jest.fn();

      const result = await makeCalendar({ contentExists }).runTask(startTask());

      expect(result.output).toHaveLength(1);

      const output = result.output[0];
      expect(output.code).toBe(200);
      expect(output.id).toBe('primary:evt1');
      expect(output.timestamp).toEqual(new Date('2026-02-20T15:30:00.000Z'));
      expect(output.content.title).toBe('Dentist appointment');
      expect(output.content.source).toBe(
        'https://www.google.com/calendar/event?eid=evt1',
      );
      expect(output.content.body).toBe(
        [
          'Tuesday, March 3, 2026, 2:00 PM to 3:00 PM (America/Los_Angeles)',
          'Location: 123 Main St',
          'Bring the insurance card & ID',
        ].join('\n'),
      );
      expect(output.content.metadata).toMatchObject({
        calendarId: 'primary',
        eventId: 'evt1',
        iCalUID: 'evt1@google.com',
        allDay: false,
        eventType: 'default',
        attendees: [
          {
            email: 'dr.smith@example.com',
            displayName: 'Dr Smith',
            responseStatus: 'accepted',
            optional: false,
            organizer: false,
          },
        ],
      });

      // Searchable by people even though they live in metadata
      expect(output.searchableText).toContain('Dentist appointment');
      expect(output.searchableText).toContain('March 3, 2026');
      expect(output.searchableText).toContain('Alan James');
      expect(output.searchableText).toContain('dr.smith@example.com');

      // Every listed event is emitted - unchanged ones are no-ops in
      // PollingService
      expect(contentExists).not.toHaveBeenCalled();
    });

    it('emits each occurrence of a recurring event as its own item', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([
          timedEvent({
            id: 'standup_20260303T140000Z',
            summary: 'Standup',
            recurringEventId: 'standup',
            originalStartTime: { dateTime: '2026-03-03T14:00:00-08:00' },
          }),
          timedEvent({
            id: 'standup_20260310T140000Z',
            summary: 'Standup',
            recurringEventId: 'standup',
            start: {
              dateTime: '2026-03-10T14:00:00-07:00',
              timeZone: 'America/Los_Angeles',
            },
            end: {
              dateTime: '2026-03-10T15:00:00-07:00',
              timeZone: 'America/Los_Angeles',
            },
          }),
        ]),
      );

      const result = await makeCalendar().runTask(startTask());

      expect(result.output.map((o) => o.id)).toEqual([
        'primary:standup_20260303T140000Z',
        'primary:standup_20260310T140000Z',
      ]);
      expect(result.output[1].content.body).toContain(
        'Tuesday, March 10, 2026, 2:00 PM to 3:00 PM (America/Los_Angeles)',
      );
      expect(result.output[0].content.metadata.recurringEventId).toBe(
        'standup',
      );
      expect(result.output[0].content.body).not.toContain('Repeats');
    });

    it('drops events starting at or after the cutoff', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([
          timedEvent({ id: 'inside', start: { dateTime: daysFromNow(179) } }),
          timedEvent({
            id: 'at-cutoff',
            start: { dateTime: DEFAULT_TIME_MAX },
          }),
          timedEvent({ id: 'beyond', start: { dateTime: daysFromNow(400) } }),
          timedEvent({ id: 'all-day-beyond', start: { date: '2027-01-01' } }),
        ]),
      );

      const result = await makeCalendar().runTask(startTask());

      expect(result.output.map((o) => o.id)).toEqual(['primary:inside']);
    });

    it('queues the next page with the same cutoff and saves no state yet', async () => {
      mockEventsList.mockResolvedValueOnce(
        listResponse([timedEvent()], { nextPageToken: 'page-2' }),
      );
      const calendar = makeCalendar();

      const first = await calendar.runTask(startTask());

      expect(first.syncState).toBeUndefined();
      expect(first.tasks).toHaveLength(1);
      expect(first.tasks![0].type).toBe('listEvents');
      expect(first.tasks![0].payload).toMatchObject({
        timeMax: DEFAULT_TIME_MAX,
        pageToken: 'page-2',
      });

      // Even if the next page runs later, the cutoff doesn't move
      jest.setSystemTime(new Date(NOW.getTime() + DAY_MS));
      mockEventsList.mockResolvedValueOnce(
        listResponse([timedEvent({ id: 'evt2' })], { nextSyncToken: 'tok-1' }),
      );
      const second = await calendar.runTask(first.tasks![0]);

      expect(mockEventsList.mock.calls[1][0]).toEqual({
        calendarId: 'primary',
        maxResults: 2500,
        singleEvents: true,
        timeMax: DEFAULT_TIME_MAX,
        pageToken: 'page-2',
      });
      expect(second.output.map((o) => o.id)).toEqual(['primary:evt2']);
      expect(second.tasks).toEqual([]);
    });

    it('saves the sync token and the window it covers on the last page', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([timedEvent()], { nextSyncToken: 'tok-1' }),
      );

      const result = await makeCalendar().runTask(startTask());

      expect(result.syncState).toEqual({
        syncToken: 'tok-1',
        windowEnd: DEFAULT_TIME_MAX,
      });
      expect(result.tasks).toEqual([]);
    });

    it('saves a null token when Google returns none, so the next sync is full again', async () => {
      mockEventsList.mockResolvedValue(listResponse([timedEvent()]));

      const result = await makeCalendar().runTask(startTask());

      expect(result.syncState).toEqual({
        syncToken: null,
        windowEnd: DEFAULT_TIME_MAX,
      });
    });

    it('skips events with no id, and emits a delete output for cancelled events', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([
          timedEvent({ id: undefined }),
          { id: 'gone', status: 'cancelled' },
          timedEvent({ id: 'kept' }),
        ]),
      );

      const result = await makeCalendar().runTask(startTask());

      expect(result.output.map((o) => o.id)).toEqual([
        'primary:gone',
        'primary:kept',
      ]);
      expect(result.output[0].deleted).toBe(true);
      expect(result.output[1].deleted).toBeUndefined();
    });

    it('emits private events with their visibility in metadata', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([timedEvent({ visibility: 'private' })]),
      );

      const result = await makeCalendar().runTask(startTask());

      expect(result.output).toHaveLength(1);
      expect(result.output[0].content.metadata.visibility).toBe('private');
    });

    it('falls back to a placeholder title when summary is missing', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([timedEvent({ summary: undefined })]),
      );

      const result = await makeCalendar().runTask(startTask());

      expect(result.output[0].content.title).toBe('(No title)');
    });

    it('returns no output and leaves state alone when listing fails', async () => {
      mockEventsList.mockRejectedValue(new Error('boom'));

      const result = await makeCalendar().runTask(startTask());

      expect(result.output).toEqual([]);
      expect(result.tasks).toEqual([]);
      expect(result.syncState).toBeUndefined();
    });
  });

  describe('incremental sync (stored sync token)', () => {
    const syncState = { syncToken: 'tok-1', windowEnd: WINDOW_END };

    it('asks only for changes since the stored token, with no time bounds', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([], { nextSyncToken: 'tok-2' }),
      );

      await makeCalendar({ syncState }).runTask(startTask());

      expect(mockEventsList).toHaveBeenCalledTimes(1);
      expect(mockEventsList.mock.calls[0][0]).toEqual({
        calendarId: 'primary',
        maxResults: 2500,
        singleEvents: true,
        syncToken: 'tok-1',
      });
    });

    it('emits changed events, drops ones starting after the cutoff, and emits a delete output for cancelled events', async () => {
      mockEventsList.mockResolvedValue(
        listResponse(
          [
            timedEvent({ id: 'changed' }),
            timedEvent({
              id: 'far-off',
              start: { dateTime: daysFromNow(400) },
            }),
            { id: 'deleted', status: 'cancelled' },
          ],
          { nextSyncToken: 'tok-2' },
        ),
      );

      const result = await makeCalendar({ syncState }).runTask(startTask());

      expect(result.output.map((o) => o.id)).toEqual([
        'primary:changed',
        'primary:deleted',
      ]);
      expect(result.output[1].deleted).toBe(true);
    });

    it('pages through changes with the same token and saves no state yet', async () => {
      mockEventsList.mockResolvedValueOnce(
        listResponse([timedEvent()], { nextPageToken: 'page-2' }),
      );
      const calendar = makeCalendar({ syncState });

      const first = await calendar.runTask(startTask());

      expect(first.syncState).toBeUndefined();
      expect(first.tasks).toHaveLength(1);
      expect(first.tasks![0].type).toBe('listChanges');
      expect(first.tasks![0].payload).toMatchObject({
        syncToken: 'tok-1',
        timeMin: WINDOW_END,
        timeMax: DEFAULT_TIME_MAX,
        pageToken: 'page-2',
      });

      mockEventsList.mockResolvedValueOnce(
        listResponse([], { nextSyncToken: 'tok-2' }),
      );
      await calendar.runTask(first.tasks![0]);

      expect(mockEventsList.mock.calls[1][0]).toEqual({
        calendarId: 'primary',
        maxResults: 2500,
        singleEvents: true,
        syncToken: 'tok-1',
        pageToken: 'page-2',
      });
    });

    it('saves the new token and queues a window extension on the last page', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([], { nextSyncToken: 'tok-2' }),
      );

      const result = await makeCalendar({ syncState }).runTask(startTask());

      expect(result.syncState).toEqual({ syncToken: 'tok-2' });
      expect(result.tasks).toHaveLength(1);
      expect(result.tasks![0].type).toBe('extendWindow');
      expect(result.tasks![0].payload).toMatchObject({
        timeMin: WINDOW_END,
        timeMax: DEFAULT_TIME_MAX,
        pageToken: null,
      });
    });

    it('skips the window extension when the window already reaches the cutoff', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([], { nextSyncToken: 'tok-2' }),
      );

      // maxFutureDays was lowered since the window was stored
      const result = await makeCalendar({
        syncState,
        config: { maxFutureDays: 30 },
      }).runTask(startTask());

      expect(result.tasks).toEqual([]);
      expect(result.syncState).toEqual({ syncToken: 'tok-2' });
    });

    it('clears the state and starts a full sync when the token has expired (410)', async () => {
      const gone: any = new Error('Sync token is no longer valid');
      gone.code = 410;
      mockEventsList.mockRejectedValue(gone);

      const result = await makeCalendar({ syncState }).runTask(startTask());

      expect(mockEventsList).toHaveBeenCalledTimes(1);
      expect(result.output).toEqual([]);
      expect(result.syncState).toEqual({ syncToken: null, windowEnd: null });
      expect(result.tasks).toHaveLength(1);
      expect(result.tasks![0].type).toBe('listEvents');
      expect(result.tasks![0].payload).toMatchObject({
        timeMax: DEFAULT_TIME_MAX,
        pageToken: null,
      });
    });

    it('keeps the stored token after a credential refresh', async () => {
      mockEventsList
        .mockRejectedValueOnce(unauthorizedError())
        .mockResolvedValueOnce(listResponse([], { nextSyncToken: 'tok-2' }));
      mockRefreshAccessToken.mockResolvedValue({
        credentials: { access_token: 'new-access-token' },
      });

      const result = await makeCalendar({
        syncState,
        credentialService: refreshingCredentialService(),
      }).runTask(startTask());

      expect(mockEventsList).toHaveBeenCalledTimes(2);
      expect(mockEventsList.mock.calls[1][0].syncToken).toBe('tok-1');
      expect(result.syncState).toEqual({ syncToken: 'tok-2' });
    });

    it('leaves state alone on any other error', async () => {
      mockEventsList.mockRejectedValue(new Error('boom'));

      const result = await makeCalendar({ syncState }).runTask(startTask());

      expect(result.output).toEqual([]);
      expect(result.tasks).toEqual([]);
      expect(result.syncState).toBeUndefined();
    });
  });

  describe('window extension', () => {
    const extendTask = (pageToken: string | null = null) =>
      new GoogleCalendarTask(
        'extendWindow',
        new GoogleCalendarTaskPayload({
          timeMin: WINDOW_END,
          timeMax: DEFAULT_TIME_MAX,
          pageToken,
        }),
      );

    it('lists only events in the newly covered slice', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([
          timedEvent({ id: 'new', start: { dateTime: daysFromNow(175) } }),
        ]),
      );

      const result = await makeCalendar().runTask(extendTask());

      expect(mockEventsList.mock.calls[0][0]).toEqual({
        calendarId: 'primary',
        maxResults: 2500,
        singleEvents: true,
        timeMin: WINDOW_END,
        timeMax: DEFAULT_TIME_MAX,
      });
      expect(result.output.map((o) => o.id)).toEqual(['primary:new']);
    });

    it('moves windowEnd forward on the last page', async () => {
      mockEventsList.mockResolvedValue(listResponse([]));

      const result = await makeCalendar().runTask(extendTask());

      expect(result.syncState).toEqual({ windowEnd: DEFAULT_TIME_MAX });
      expect(result.tasks).toEqual([]);
    });

    it('pages without saving state until the last page', async () => {
      mockEventsList.mockResolvedValue(
        listResponse([], { nextPageToken: 'page-2' }),
      );

      const result = await makeCalendar().runTask(extendTask());

      expect(result.syncState).toBeUndefined();
      expect(result.tasks![0].type).toBe('extendWindow');
      expect(result.tasks![0].payload).toMatchObject({
        timeMin: WINDOW_END,
        timeMax: DEFAULT_TIME_MAX,
        pageToken: 'page-2',
      });
    });
  });

  describe('auth errors', () => {
    it('refreshes credentials and retries once on a 401', async () => {
      mockEventsList
        .mockRejectedValueOnce(unauthorizedError())
        .mockResolvedValueOnce(listResponse([timedEvent()]));
      mockRefreshAccessToken.mockResolvedValue({
        credentials: { access_token: 'new-access-token' },
      });
      const credentialService = refreshingCredentialService();

      const result = await makeCalendar({ credentialService }).runTask(
        startTask(),
      );

      expect(credentialService.getOAuthCredentials).toHaveBeenCalledTimes(1);
      expect(mockEventsList).toHaveBeenCalledTimes(2);
      expect(mockSetCredentials).toHaveBeenLastCalledWith({
        access_token: 'new-access-token',
        refresh_token: 'test-refresh-token',
      });
      expect(result.output).toHaveLength(1);
    });

    it('gives up after one retry and returns no output', async () => {
      mockEventsList.mockRejectedValue(unauthorizedError());
      mockRefreshAccessToken.mockResolvedValue({
        credentials: { access_token: 'new-access-token' },
      });

      const result = await makeCalendar({
        credentialService: refreshingCredentialService(),
      }).runTask(startTask());

      expect(mockEventsList).toHaveBeenCalledTimes(2);
      expect(result.output).toEqual([]);
      expect(result.tasks).toEqual([]);
    });
  });

  it('returns an empty result for an unknown task type', async () => {
    const result = await makeCalendar().runTask(
      new GoogleCalendarTask('unknown' as any, {}),
    );

    expect(result.output).toEqual([]);
    expect(mockEventsList).not.toHaveBeenCalled();
  });

  describe('validateAuthentication', () => {
    it('returns true when a minimal events.list succeeds', async () => {
      mockEventsList.mockResolvedValue(listResponse([]));

      await expect(makeCalendar().validateAuthentication()).resolves.toBe(true);
      expect(mockEventsList).toHaveBeenCalledWith({
        calendarId: 'primary',
        maxResults: 1,
      });
    });

    it('returns false when events.list fails', async () => {
      mockEventsList.mockRejectedValue(new Error('boom'));

      await expect(makeCalendar().validateAuthentication()).resolves.toBe(
        false,
      );
    });
  });

  describe('formatDateLine', () => {
    it('formats a single all-day event', () => {
      expect(
        makeCalendar().formatDateLine(
          { start: { date: '2026-03-03' }, end: { date: '2026-03-04' } },
          null,
        ),
      ).toBe('Tuesday, March 3, 2026 (all day)');
    });

    it('treats end.date as exclusive for multi-day all-day events', () => {
      expect(
        makeCalendar().formatDateLine(
          { start: { date: '2026-03-03' }, end: { date: '2026-03-06' } },
          null,
        ),
      ).toBe('Tuesday, March 3, 2026 to Thursday, March 5, 2026 (all day)');
    });

    it('falls back to the calendar time zone', () => {
      expect(
        makeCalendar().formatDateLine(
          {
            start: { dateTime: '2026-03-03T19:00:00Z' },
            end: { dateTime: '2026-03-03T20:30:00Z' },
          },
          'America/New_York',
        ),
      ).toBe('Tuesday, March 3, 2026, 2:00 PM to 3:30 PM (America/New_York)');
    });

    it('shows both days for an event that crosses midnight', () => {
      expect(
        makeCalendar().formatDateLine(
          {
            start: { dateTime: '2026-03-03T23:00:00Z', timeZone: 'UTC' },
            end: { dateTime: '2026-03-04T01:00:00Z', timeZone: 'UTC' },
          },
          null,
        ),
      ).toBe(
        'Tuesday, March 3, 2026, 11:00 PM to Wednesday, March 4, 2026, 1:00 AM (UTC)',
      );
    });

    it('falls back to UTC for an unknown time zone', () => {
      expect(
        makeCalendar().formatDateLine(
          {
            start: { dateTime: '2026-03-03T14:00:00Z', timeZone: 'Not/AZone' },
            end: { dateTime: '2026-03-03T15:00:00Z' },
          },
          null,
        ),
      ).toBe('Tuesday, March 3, 2026, 2:00 PM to 3:00 PM (UTC)');
    });

    it('returns an empty string with no usable start', () => {
      expect(makeCalendar().formatDateLine({}, null)).toBe('');
    });
  });
});
