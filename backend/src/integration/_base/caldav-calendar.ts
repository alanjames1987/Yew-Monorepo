import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  contentStateMetadata,
  Identity,
} from './main';
import { ApiClient } from './http';
import { MAX_FILE_TEXT_LENGTH } from '../../common/file-text/extract-file-text';
import {
  Calendar,
  CalendarObject,
  listCalendars,
  listObjects,
  readObjects,
} from './caldav';
import { caldavCalendarLogs } from './caldav-calendar.log';
import { IcalEvent, IcalTime, parseEvent } from './ical';

const EVENTS_PER_TASK = 50;

export type CalDavCalendarTaskType = 'start' | 'listEvents' | 'readEvents';

export interface CalDavCalendarTaskPayload {
  // The calendar's server, when it isn't the one signed in to (iCloud)
  origin?: string;
  calendar?: Calendar;
  hrefs?: string[];
}

export class CalDavCalendarTask extends BaseTask<CalDavCalendarTaskPayload> {
  type: CalDavCalendarTaskType;

  constructor(
    type: CalDavCalendarTaskType,
    payload: CalDavCalendarTaskPayload = {},
  ) {
    super({ type, payload });
    this.type = type;
  }
}

export class CalDavCalendarTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: CalDavCalendarTask[];

  constructor(config: Partial<CalDavCalendarTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
  }
}

export interface CalDavRawEvent {
  calendar: Calendar;
  object: CalendarObject;
  event: IcalEvent;
}

/**
 * Indexes the events of a CalDAV server's calendars. Each sync lists every
 * calendar's events with their etags, reads the changed ones 50 at a time
 * with a calendar-multiget, and removes the missing ones. Nextcloud
 * Calendar and CalDAV differ only in where the calendars are and where a
 * result links to.
 */
export abstract class CalDavCalendarIntegration extends BaseIntegration {
  // Shown in errors, such as "Nextcloud"
  protected abstract readonly service: string;
  // Starts every event's id
  protected abstract readonly idPrefix: string;
  protected authHeaders: Record<string, string> = {};
  protected chosenCalendars: string[] = [];

  /** The URL of the collection that holds the user's calendars. */
  protected abstract calendarHome(): Promise<string>;

  /** Where a result opens. */
  protected abstract sourceOf(event: IcalEvent): string;

  /** Saves the login and the calendars named in the settings. */
  protected useLogin(
    username: string,
    password: string,
    calendars: unknown,
  ): void {
    this.authHeaders = {
      Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
    };
    this.chosenCalendars = String(calendars ?? '')
      .split(',')
      .map((name) => {
        return name.trim().toLowerCase();
      })
      .filter(Boolean);
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      const home = new URL(await this.calendarHome());
      await listCalendars(this.clientFor(home.origin), pathOf(home));
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        caldavCalendarLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(
    task: CalDavCalendarTask,
  ): Promise<CalDavCalendarTaskResult> {
    this.logger?.logWithContext(
      caldavCalendarLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    const { calendar, hrefs, origin } = task.payload;
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listEvents' && calendar) {
      return this.listEvents(calendar, origin);
    }
    if (task.type === 'readEvents' && calendar) {
      return this.readEvents(calendar, hrefs ?? [], origin);
    }
    this.logger?.warnWithContext(
      caldavCalendarLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new CalDavCalendarTaskResult();
  }

  public toContent(raw: CalDavRawEvent): BaseContent {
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

    return {
      title: event.summary || '(No title)',
      body: body.slice(0, MAX_FILE_TEXT_LENGTH),
      source: this.sourceOf(event),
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

  private async start(): Promise<CalDavCalendarTaskResult> {
    const home = new URL(await this.calendarHome());
    const origin = home.origin;
    const calendars = (
      await listCalendars(this.clientFor(origin), pathOf(home))
    ).filter((calendar) => {
      return (
        this.chosenCalendars.length === 0 ||
        this.chosenCalendars.includes(calendar.name.toLowerCase())
      );
    });
    const missing = this.chosenCalendars.filter((name) => {
      return !calendars.some((calendar) => {
        return calendar.name.toLowerCase() === name;
      });
    });
    if (missing.length > 0) {
      throw new Error(
        `${this.service} has no calendar ${missing.join(', ')}, or you can't see it`,
      );
    }

    // Events of calendars that were deleted, unshared or taken off the list
    const gone = [...(await this.getKnownExternalIds(this.idPrefix))].filter(
      (id) => {
        return !calendars.some((calendar) => {
          return id.startsWith(this.externalId(calendar.href));
        });
      },
    );
    return new CalDavCalendarTaskResult({
      output: gone.map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks: calendars.map((calendar) => {
        return new CalDavCalendarTask('listEvents', { calendar, origin });
      }),
    });
  }

  /** Lists a calendar's events by etag, and reads only the changed ones. */
  private async listEvents(
    calendar: Calendar,
    origin?: string,
  ): Promise<CalDavCalendarTaskResult> {
    const objects = await listObjects(this.clientFor(origin), calendar.href);
    const savedStates = await this.getContentState(
      objects.map(({ href }) => {
        return this.externalId(href);
      }),
    );
    const changed = objects
      .filter((object) => {
        const saved = savedStates.get(this.externalId(object.href));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).etag !== object.etag
        );
      })
      .map(({ href }) => {
        return href;
      });
    const goneIds = await this.getKnownExternalIds(
      this.externalId(calendar.href),
    );
    objects.forEach(({ href }) => {
      goneIds.delete(this.externalId(href));
    });

    this.logger?.logWithContext(
      caldavCalendarLogs.calendarCompared.replace({
        calendar: calendar.name,
        eventCount: objects.length,
        changedCount: changed.length,
        deletedCount: goneIds.size,
      }),
      this.logContext('listEvents'),
    );
    const tasks: CalDavCalendarTask[] = [];
    for (let start = 0; start < changed.length; start += EVENTS_PER_TASK) {
      tasks.push(
        new CalDavCalendarTask('readEvents', {
          calendar,
          origin,
          hrefs: changed.slice(start, start + EVENTS_PER_TASK),
        }),
      );
    }
    return new CalDavCalendarTaskResult({
      output: [...goneIds].map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks,
    });
  }

  private async readEvents(
    calendar: Calendar,
    hrefs: string[],
    origin?: string,
  ): Promise<CalDavCalendarTaskResult> {
    const objects = await readObjects(
      this.clientFor(origin),
      calendar.href,
      hrefs,
    );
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
            id: this.externalId(href),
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
          id: this.externalId(href),
          timestamp: event.start?.date ?? null,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }
    return new CalDavCalendarTaskResult({ output });
  }

  /** A client for the calendar's server; the home's when none is given. */
  protected clientFor(origin?: string): ApiClient {
    return new ApiClient(
      this.service,
      origin ?? this.defaultOrigin(),
      this.authHeaders,
    );
  }

  /** The server the calendars are on, for tasks queued without one. */
  protected abstract defaultOrigin(): string;

  /** The event's path on the server, which holds the calendar's. */
  protected externalId(href: string): string {
    return `${this.idPrefix}${href}`;
  }

  protected logContext(method: string) {
    return {
      module: this.constructor.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

// The CalDAV client encodes paths itself, and compares them decoded
function pathOf(url: URL): string {
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return url.pathname;
  }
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
