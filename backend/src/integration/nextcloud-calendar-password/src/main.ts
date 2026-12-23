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
  stringValue,
} from '../../_base/main';
import { ApiClient, normalizeBaseUrl } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import {
  Calendar,
  CalendarObject,
  listCalendars,
  listObjects,
  readObjects,
} from './caldav';
import { IcalEvent, IcalTime, parseEvent } from './ical';
import { nextcloudCalendarPasswordLogs } from './nextcloud-calendar-password.log';

const ID_PREFIX = 'nextcloud-calendar:';
const EVENTS_PER_TASK = 50;

export type NextcloudCalendarTaskType = 'start' | 'listEvents' | 'readEvents';

export interface NextcloudCalendarTaskPayload {
  calendar?: Calendar;
  hrefs?: string[];
}

export class NextcloudCalendarTask extends BaseTask<NextcloudCalendarTaskPayload> {
  type: NextcloudCalendarTaskType;

  constructor(
    type: NextcloudCalendarTaskType,
    payload: NextcloudCalendarTaskPayload = {},
  ) {
    super({ type, payload });
    this.type = type;
  }
}

export class NextcloudCalendarTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: NextcloudCalendarTask[];

  constructor(config: Partial<NextcloudCalendarTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
  }
}

export interface NextcloudCalendarRawEvent {
  calendar: Calendar;
  object: CalendarObject;
  event: IcalEvent;
}

export class NextcloudCalendarIntegration extends BaseIntegration {
  private client: ApiClient;
  private serverUrl: string;
  private homePath: string;
  private chosenCalendars: string[];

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
    this.serverUrl = normalizeBaseUrl(stringValue(credentials.serverUrl) ?? '');
    const username = stringValue(credentials.username) ?? '';
    const login = Buffer.from(
      `${username}:${stringValue(credentials.appPassword) ?? ''}`,
    ).toString('base64');
    // CalDAV answers with absolute paths, so requests start at the origin.
    // Registration builds every integration without credentials.
    const url = URL.canParse(this.serverUrl)
      ? new URL(this.serverUrl)
      : new URL('http://localhost');
    this.homePath = `${url.pathname.replace(/\/$/, '')}/remote.php/dav/calendars/${username}/`;
    this.client = new ApiClient('Nextcloud', url.origin, {
      Authorization: `Basic ${login}`,
    });
    this.chosenCalendars = String(credentials.calendars ?? '')
      .split(',')
      .map((name) => {
        return name.trim().toLowerCase();
      })
      .filter(Boolean);
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await listCalendars(this.client, this.homePath);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        nextcloudCalendarPasswordLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(
    task: NextcloudCalendarTask,
  ): Promise<NextcloudCalendarTaskResult> {
    this.logger?.logWithContext(
      nextcloudCalendarPasswordLogs.taskReceived.replace({
        taskType: task.type,
      }),
      this.logContext('runTask'),
    );
    const { calendar, hrefs } = task.payload;
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listEvents' && calendar) {
      return this.listEvents(calendar);
    }
    if (task.type === 'readEvents' && calendar) {
      return this.readEvents(calendar, hrefs ?? []);
    }
    this.logger?.warnWithContext(
      nextcloudCalendarPasswordLogs.taskTypeUnknown.replace({
        taskType: task.type,
      }),
      this.logContext('runTask'),
    );
    return new NextcloudCalendarTaskResult();
  }

  public toContent(raw: NextcloudCalendarRawEvent): BaseContent {
    const { calendar, object, event } = raw;
    const body = [
      whenLine(event),
      event.location ? `Location: ${event.location}` : '',
      event.description,
    ]
      .filter(Boolean)
      .join('\n');
    const identities: Identity[] = [
      ...personIdentities(event.organizer, 'organizer'),
      ...event.attendees
        .filter((attendee) => {
          return attendee.email !== event.organizer?.email;
        })
        .flatMap((attendee) => {
          return personIdentities(attendee, 'participant');
        }),
    ];
    const day = event.start?.local.slice(0, 10);

    return {
      title: event.summary || '(No title)',
      body: body.slice(0, MAX_FILE_TEXT_LENGTH),
      // Opens the day in the Calendar app; it has no link to one event
      source: day
        ? `${this.serverUrl}/index.php/apps/calendar/timeGridDay/${day}`
        : `${this.serverUrl}/index.php/apps/calendar`,
      identities,
      metadata: {
        calendarName: calendar.name,
        uid: event.uid,
        etag: object.etag,
        start: event.start?.local ?? null,
        end: event.end?.local ?? null,
        timeZone: event.start?.timeZone ?? null,
        allDay: event.start?.allDay ?? false,
        repeats: event.repeats,
        status: event.status || null,
      },
    };
  }

  private async start(): Promise<NextcloudCalendarTaskResult> {
    const calendars = (await listCalendars(this.client, this.homePath)).filter(
      (calendar) => {
        return (
          this.chosenCalendars.length === 0 ||
          this.chosenCalendars.includes(calendar.name.toLowerCase())
        );
      },
    );
    const missing = this.chosenCalendars.filter((name) => {
      return !calendars.some((calendar) => {
        return calendar.name.toLowerCase() === name;
      });
    });
    if (missing.length > 0) {
      throw new Error(
        `Nextcloud has no calendar ${missing.join(', ')}, or you can't see it`,
      );
    }

    // Events of calendars that were deleted, unshared or taken off the list
    const gone = [...(await this.getKnownExternalIds(ID_PREFIX))].filter(
      (id) => {
        return !calendars.some((calendar) => {
          return id.startsWith(externalId(calendar.href));
        });
      },
    );
    return new NextcloudCalendarTaskResult({
      output: gone.map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks: calendars.map((calendar) => {
        return new NextcloudCalendarTask('listEvents', { calendar });
      }),
    });
  }

  /** Lists a calendar's events by etag, and reads only the changed ones. */
  private async listEvents(
    calendar: Calendar,
  ): Promise<NextcloudCalendarTaskResult> {
    const objects = await listObjects(this.client, calendar.href);
    const savedStates = await this.getContentState(
      objects.map(({ href }) => {
        return externalId(href);
      }),
    );
    const changed = objects
      .filter((object) => {
        const saved = savedStates.get(externalId(object.href));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).etag !== object.etag
        );
      })
      .map(({ href }) => {
        return href;
      });
    const goneIds = await this.getKnownExternalIds(externalId(calendar.href));
    objects.forEach(({ href }) => {
      goneIds.delete(externalId(href));
    });

    this.logger?.logWithContext(
      nextcloudCalendarPasswordLogs.calendarCompared.replace({
        calendar: calendar.name,
        eventCount: objects.length,
        changedCount: changed.length,
        deletedCount: goneIds.size,
      }),
      this.logContext('listEvents'),
    );
    const tasks: NextcloudCalendarTask[] = [];
    for (let start = 0; start < changed.length; start += EVENTS_PER_TASK) {
      tasks.push(
        new NextcloudCalendarTask('readEvents', {
          calendar,
          hrefs: changed.slice(start, start + EVENTS_PER_TASK),
        }),
      );
    }
    return new NextcloudCalendarTaskResult({
      output: [...goneIds].map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks,
    });
  }

  private async readEvents(
    calendar: Calendar,
    hrefs: string[],
  ): Promise<NextcloudCalendarTaskResult> {
    const objects = await readObjects(this.client, calendar.href, hrefs);
    const output: BaseTaskOutput[] = [];
    for (const href of hrefs) {
      const object = objects.find((item) => {
        return item.href === href;
      });
      const event = object ? parseEvent(object.data ?? '') : null;
      if (!object) {
        // Deleted since it was listed
        output.push(
          new BaseTaskOutput({
            code: 200,
            id: externalId(href),
            deleted: true,
          }),
        );
        continue;
      }
      if (!event) {
        // A to-do or a journal entry, not an event
        continue;
      }
      const content = this.toContent({ calendar, object, event });
      output.push(
        new BaseTaskOutput({
          code: 200,
          id: externalId(href),
          timestamp: event.start?.date ?? null,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }
    return new NextcloudCalendarTaskResult({ output });
  }

  private logContext(method: string) {
    return {
      module: NextcloudCalendarIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

/** The event's path on the server, which holds the calendar's. */
function externalId(href: string): string {
  return `${ID_PREFIX}${href}`;
}

function whenLine(event: IcalEvent): string {
  const { start, end } = event;
  if (!start) {
    return '';
  }
  const repeats = event.repeats ? ', repeating' : '';
  if (start.allDay) {
    const lastDay = end?.allDay ? dayBefore(end) : null;
    return lastDay && lastDay > start.local
      ? `When: ${start.local} to ${lastDay}, all day${repeats}`
      : `When: ${start.local}, all day${repeats}`;
  }
  const zone = start.timeZone ? ` (${start.timeZone})` : '';
  if (!end) {
    return `When: ${start.local}${zone}${repeats}`;
  }
  const endText =
    end.local.slice(0, 10) === start.local.slice(0, 10)
      ? end.local.slice(11)
      : end.local;
  return `When: ${start.local} to ${endText}${zone}${repeats}`;
}

// An all-day event's end is the day after it
function dayBefore(time: IcalTime): string {
  const date = new Date(`${time.local}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function personIdentities(
  person: { email: string | null; name: string | null } | null,
  role: 'organizer' | 'participant',
): Identity[] {
  if (!person) {
    return [];
  }
  return [person.email, person.name?.toLowerCase()]
    .filter((value): value is string => {
      return Boolean(value);
    })
    .map((value) => {
      return { value, role };
    });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: NextcloudCalendarIntegration,
  };
};
