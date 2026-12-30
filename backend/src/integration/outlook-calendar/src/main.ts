import manifest from '../manifest.json';

import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  contentStateMetadata,
  ContentStateReader,
  CredentialRefresher,
  Identity,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
} from '../../_base/main';
import { ApiError } from '../../_base/http';
import {
  authorizationUrl,
  exchangeCode,
  OAuthClient,
  tokenCredentials,
} from '../../_base/oauth';
import { GRAPH_URL, GraphPage, microsoftProvider } from '../../_base/microsoft';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import { htmlToText } from '../../../common/html-text/html-to-text';
import { outlookCalendarLogs } from './outlook-calendar.log';

const OUTLOOK_CALENDAR = microsoftProvider('Microsoft Outlook Calendar', [
  'Calendars.Read',
]);
const ID_PREFIX = 'outlook-calendar:';
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_FUTURE_DAYS = 180;
// How far back the calendar is read, from the first sync on
const PAST_DAYS = 3650;
// The window reaches this much past the days ahead, so it only has to be
// moved, and the calendar listed again, about once a month
const WINDOW_SLACK_DAYS = 30;
const PAGE_SIZE = 100;

export type OutlookCalendarTaskType = 'start' | 'listEvents';

export interface OutlookCalendarTaskPayload {
  // A page or delta link from Graph; none for the window's first page
  link?: string;
  windowStart?: string;
  windowEnd?: string;
  // Once the last changes are read, list the calendar again up to this
  // later windowEnd instead of keeping the delta link
  moveWindowTo?: string;
}

export class OutlookCalendarTask extends BaseTask<OutlookCalendarTaskPayload> {
  type: OutlookCalendarTaskType;

  constructor(
    type: OutlookCalendarTaskType,
    payload: OutlookCalendarTaskPayload = {},
  ) {
    super({ type, payload });
    this.type = type;
  }
}

export class OutlookCalendarTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: OutlookCalendarTask[];
  syncState?: Record<string, string | null>;

  constructor(config: Partial<OutlookCalendarTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

interface GraphAddress {
  emailAddress?: { name?: string; address?: string };
}

interface GraphTime {
  dateTime: string;
  timeZone: string;
}

export interface OutlookEvent {
  id: string;
  '@removed'?: unknown;
  subject?: string | null;
  body?: { contentType: 'html' | 'text'; content: string };
  start?: GraphTime;
  end?: GraphTime;
  originalStartTimeZone?: string | null;
  isAllDay?: boolean;
  isCancelled?: boolean;
  location?: { displayName?: string | null } | null;
  organizer?: GraphAddress | null;
  attendees?: (GraphAddress & { type?: string })[];
  webLink?: string;
  changeKey?: string;
  lastModifiedDateTime?: string;
  type?: string;
  seriesMasterId?: string | null;
  showAs?: string;
  sensitivity?: string;
  onlineMeeting?: { joinUrl?: string | null } | null;
}

/**
 * Reads the calendar through Graph's calendarView delta, so recurring events
 * come as their occurrences. A delta link only covers the window it was made
 * for, so once the days ahead pass its end, the last changes are read and
 * the calendar is listed again over a later window.
 */
export class OutlookCalendarIntegration extends BaseIntegration {
  private client: OAuthClient;
  private syncState: Record<string, unknown>;
  private maxFutureDays: number;

  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    return authorizationUrl(
      OUTLOOK_CALENDAR,
      redirectUri,
      state,
      integrationConfig,
    );
  }

  static exchangeCodeForTokens(
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return exchangeCode(OUTLOOK_CALENDAR, code, redirectUri, integrationConfig);
  }

  static validateTokens(
    tokens: Record<string, unknown>,
  ): IntegrationCredentials {
    return tokenCredentials(tokens);
  }

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    integrationManifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest,
      knownExternalIdsReader,
    );
    this.client = new OAuthClient(
      OUTLOOK_CALENDAR,
      credentials,
      credentialService,
      userIntegrationId,
    );
    this.syncState = reservedCredential(credentials, '__syncState');
    this.maxFutureDays = parseMaxFutureDays(
      reservedCredential(credentials, '__config').maxFutureDays,
    );
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.client.getJson(`${GRAPH_URL}/me/calendar`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        outlookCalendarLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(
    task: OutlookCalendarTask,
  ): Promise<OutlookCalendarTaskResult> {
    this.logger?.logWithContext(
      outlookCalendarLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listEvents') {
      return this.listEvents(task.payload);
    }
    this.logger?.warnWithContext(
      outlookCalendarLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new OutlookCalendarTaskResult();
  }

  public toContent(event: OutlookEvent): BaseContent {
    const body = event.body ?? { contentType: 'text', content: '' };
    const description = (
      body.contentType === 'html' ? htmlToText(body.content) : body.content
    ).trim();
    const location = event.location?.displayName?.trim();
    const timeZone = displayTimeZone(event.originalStartTimeZone);
    const organizerEmail =
      event.organizer?.emailAddress?.address?.toLowerCase() ?? null;
    const attendees = (event.attendees ?? []).filter(({ emailAddress }) => {
      return emailAddress?.address?.toLowerCase() !== organizerEmail;
    });

    return {
      title: event.subject || '(No title)',
      body: [
        whenLine(event, timeZone),
        location ? `Location: ${location}` : '',
        description,
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, MAX_FILE_TEXT_LENGTH),
      source: event.webLink ?? 'https://outlook.office.com/calendar/',
      metadata: {
        start: utcOf(event.start)?.toISOString() ?? null,
        end: utcOf(event.end)?.toISOString() ?? null,
        allDay: event.isAllDay ?? false,
        timeZone,
        location: location || null,
        organizer: event.organizer ? formatAddress(event.organizer) : null,
        attendees: attendees.map(formatAddress).join(', '),
        type: event.type ?? null,
        seriesMasterId: event.seriesMasterId ?? null,
        showAs: event.showAs ?? null,
        sensitivity: event.sensitivity ?? null,
        joinUrl: event.onlineMeeting?.joinUrl ?? null,
        changeKey: event.changeKey ?? null,
      },
      identities: [
        ...identitiesOf(event.organizer ? [event.organizer] : [], 'organizer'),
        ...identitiesOf(attendees, 'participant'),
      ],
    };
  }

  /** Events stay searchable by who organized and attended them. */
  public toSearchableText(content: BaseContent): string {
    const { organizer, attendees } = content.metadata || {};
    return [super.toSearchableText(content), organizer, attendees]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  private start(): Promise<OutlookCalendarTaskResult> {
    const now = Date.now();
    const neededEnd = now + this.maxFutureDays * DAY_MS;
    const newEnd = new Date(neededEnd + WINDOW_SLACK_DAYS * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const deltaLink = stringOf(this.syncState.deltaLink);
    const windowStart =
      stringOf(this.syncState.windowStart) ??
      new Date(now - PAST_DAYS * DAY_MS).toISOString().slice(0, 10);
    const windowEnd = stringOf(this.syncState.windowEnd);

    if (!deltaLink || !windowEnd || this.forceRefetch) {
      return this.listEvents({ windowStart, windowEnd: newEnd });
    }
    if (dayStart(windowEnd) < neededEnd) {
      // Read what changed in the old window first, so deletions in it
      // aren't missed, then list the calendar over the later one
      return this.listEvents({
        link: deltaLink,
        windowStart,
        windowEnd,
        moveWindowTo: newEnd,
      });
    }
    return this.listEvents({ link: deltaLink, windowStart, windowEnd });
  }

  private async listEvents(
    payload: OutlookCalendarTaskPayload,
  ): Promise<OutlookCalendarTaskResult> {
    const { windowStart, windowEnd, moveWindowTo } = payload;
    const url =
      payload.link ??
      `${GRAPH_URL}/me/calendarView/delta?` +
        new URLSearchParams({
          startDateTime: `${windowStart}T00:00:00Z`,
          endDateTime: `${windowEnd}T00:00:00Z`,
        }).toString();

    let page: GraphPage<OutlookEvent>;
    try {
      const response = await this.client.request(url, {
        headers: { Prefer: `odata.maxpagesize=${PAGE_SIZE}` },
      });
      page = (await response.json()) as GraphPage<OutlookEvent>;
    } catch (error) {
      // A delta link Graph has forgotten: list the calendar from the start
      if (payload.link && isForgottenDelta(error)) {
        this.logger?.warnWithContext(
          outlookCalendarLogs.deltaExpired,
          this.logContext('listEvents'),
        );
        return new OutlookCalendarTaskResult({
          tasks: [
            new OutlookCalendarTask('listEvents', {
              windowStart,
              windowEnd: moveWindowTo ?? windowEnd,
            }),
          ],
          syncState: { deltaLink: null },
        });
      }
      throw error;
    }

    // A cancelled meeting is as good as gone
    const removed = page.value.filter((event) => {
      return event['@removed'] || event.isCancelled;
    });
    const present = page.value.filter((event) => {
      return !event['@removed'] && !event.isCancelled;
    });
    const savedStates = await this.getContentState(
      present.map(({ id }) => {
        return eventId(id);
      }),
    );
    const known = await this.getKnownExternalIds(ID_PREFIX);
    const output = [
      ...removed
        .filter(({ id }) => {
          // Graph also reports events outside the window this way
          return known.has(eventId(id));
        })
        .map((event) => {
          return new BaseTaskOutput({
            code: 200,
            id: eventId(event.id),
            deleted: true,
          });
        }),
      ...present
        .filter((event) => {
          const saved = savedStates.get(eventId(event.id));
          // A full listing sees every event, changed or not
          return (
            !saved ||
            this.forceRefetch ||
            contentStateMetadata(saved).changeKey !== event.changeKey
          );
        })
        .map((event) => {
          const content = this.toContent(event);
          return new BaseTaskOutput({
            code: 200,
            id: eventId(event.id),
            timestamp: event.lastModifiedDateTime
              ? new Date(event.lastModifiedDateTime)
              : null,
            content,
            searchableText: this.toSearchableText(content),
          });
        }),
    ];

    const next = page['@odata.nextLink'];
    if (next) {
      return new OutlookCalendarTaskResult({
        output,
        tasks: [
          new OutlookCalendarTask('listEvents', { ...payload, link: next }),
        ],
      });
    }
    if (moveWindowTo) {
      this.logger?.logWithContext(
        outlookCalendarLogs.windowMoved.replace({ windowEnd: moveWindowTo }),
        this.logContext('listEvents'),
      );
      return new OutlookCalendarTaskResult({
        output,
        tasks: [
          new OutlookCalendarTask('listEvents', {
            windowStart,
            windowEnd: moveWindowTo,
          }),
        ],
        syncState: { deltaLink: null },
      });
    }
    return new OutlookCalendarTaskResult({
      output,
      syncState: {
        deltaLink: page['@odata.deltaLink'] ?? null,
        windowStart,
        windowEnd,
      },
    });
  }

  private logContext(method: string) {
    return {
      module: OutlookCalendarIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function eventId(id: string): string {
  return `${ID_PREFIX}${id}`;
}

function stringOf(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function dayStart(day: string): number {
  return new Date(`${day}T00:00:00Z`).getTime();
}

// Graph answers a forgotten delta link with a 410, or a 4xx whose code is
// syncStateNotFound
function isForgottenDelta(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  const code = String(
    (error.response.data.error as { code?: unknown } | undefined)?.code ?? '',
  ).toLowerCase();
  return (
    error.status === 410 ||
    (error.status >= 400 && error.status < 500 && code === 'syncstatenotfound')
  );
}

function parseMaxFutureDays(value: unknown): number {
  const fallback = Number(manifest.config.maxFutureDays.default);
  for (const candidate of [value, fallback]) {
    const parsed = Number(candidate);
    if (
      candidate !== undefined &&
      candidate !== null &&
      candidate !== '' &&
      Number.isInteger(parsed) &&
      parsed > 0
    ) {
      return parsed;
    }
  }
  return DEFAULT_MAX_FUTURE_DAYS;
}

/** Graph's times, which come in UTC unless asked otherwise. */
function utcOf(time: GraphTime | undefined): Date | null {
  if (!time?.dateTime) {
    return null;
  }
  const zone = time.timeZone?.toUpperCase();
  const iso =
    zone === 'UTC' || !zone
      ? `${time.dateTime.replace(/Z$/, '')}Z`
      : time.dateTime;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Outlook names time zones the Windows way. The common ones, as IANA names
const WINDOWS_TIME_ZONES: Record<string, string> = {
  'Dateline Standard Time': 'Etc/GMT+12',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Alaskan Standard Time': 'America/Anchorage',
  'Pacific Standard Time': 'America/Los_Angeles',
  'US Mountain Standard Time': 'America/Phoenix',
  'Mountain Standard Time': 'America/Denver',
  'Central Standard Time': 'America/Chicago',
  'Central America Standard Time': 'America/Guatemala',
  'Canada Central Standard Time': 'America/Regina',
  'Central Standard Time (Mexico)': 'America/Mexico_City',
  'Eastern Standard Time': 'America/New_York',
  'US Eastern Standard Time': 'America/Indianapolis',
  'SA Pacific Standard Time': 'America/Bogota',
  'Atlantic Standard Time': 'America/Halifax',
  'Newfoundland Standard Time': 'America/St_Johns',
  'E. South America Standard Time': 'America/Sao_Paulo',
  'Argentina Standard Time': 'America/Buenos_Aires',
  UTC: 'UTC',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kiev',
  'GTB Standard Time': 'Europe/Bucharest',
  'Israel Standard Time': 'Asia/Jerusalem',
  'South Africa Standard Time': 'Africa/Johannesburg',
  'Egypt Standard Time': 'Africa/Cairo',
  'Russian Standard Time': 'Europe/Moscow',
  'Turkey Standard Time': 'Europe/Istanbul',
  'Arabian Standard Time': 'Asia/Dubai',
  'Pakistan Standard Time': 'Asia/Karachi',
  'India Standard Time': 'Asia/Calcutta',
  'Bangladesh Standard Time': 'Asia/Dhaka',
  'SE Asia Standard Time': 'Asia/Bangkok',
  'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore',
  'Taipei Standard Time': 'Asia/Taipei',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'E. Australia Standard Time': 'Australia/Brisbane',
  'Cen. Australia Standard Time': 'Australia/Adelaide',
  'W. Australia Standard Time': 'Australia/Perth',
  'New Zealand Standard Time': 'Pacific/Auckland',
};

/** The zone the event was made in, as an IANA name, or UTC. */
function displayTimeZone(zone: string | null | undefined): string {
  const name = WINDOWS_TIME_ZONES[zone ?? ''] ?? zone ?? 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return name;
  } catch {
    return 'UTC';
  }
}

function whenLine(event: OutlookEvent, timeZone: string): string {
  const start = utcOf(event.start);
  if (!start) {
    return '';
  }
  const end = utcOf(event.end);
  if (event.isAllDay) {
    // All-day events run from midnight to midnight, so the end is the day
    // after the last one
    const first = event.start.dateTime.slice(0, 10);
    const last = end
      ? new Date(end.getTime() - DAY_MS).toISOString().slice(0, 10)
      : first;
    return last > first
      ? `When: ${first} to ${last}, all day`
      : `When: ${first}, all day`;
  }
  const startText = localTime(start, timeZone);
  if (!end) {
    return `When: ${startText} (${timeZone})`;
  }
  const endText = localTime(end, timeZone);
  return `When: ${startText} to ${
    endText.slice(0, 10) === startText.slice(0, 10)
      ? endText.slice(11)
      : endText
  } (${timeZone})`;
}

/** YYYY-MM-DD HH:MM in the given zone. */
function localTime(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => {
    return (
      parts.find((item) => {
        return item.type === type;
      })?.value ?? ''
    );
  };
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`;
}

function formatAddress(address: GraphAddress): string {
  const { name, address: email } = address.emailAddress ?? {};
  return name && email && name !== email
    ? `${name} <${email}>`
    : email || name || '';
}

function identitiesOf(
  addresses: GraphAddress[],
  role: 'organizer' | 'participant',
): Identity[] {
  return addresses.flatMap(({ emailAddress }) => {
    return [emailAddress?.address, emailAddress?.name]
      .filter((value): value is string => {
        return Boolean(value);
      })
      .map((value) => {
        return { value: value.toLowerCase(), role };
      });
  });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: OutlookCalendarIntegration,
  };
};
