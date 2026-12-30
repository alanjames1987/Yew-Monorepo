/**
 * Reads the few fields of an iCalendar event (RFC 5545) worth searching.
 * Recurring events are read once, from their first occurrence.
 */

export interface IcalTime {
  // YYYY-MM-DD, or YYYY-MM-DD HH:MM
  local: string;
  // When the event starts, as best as can be told
  date: Date;
  allDay: boolean;
  timeZone?: string;
}

export interface IcalPerson {
  email: string | null;
  name: string | null;
}

export interface IcalEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  start: IcalTime | null;
  end: IcalTime | null;
  repeats: boolean;
  status: string;
  organizer: IcalPerson | null;
  attendees: IcalPerson[];
}

interface Line {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** The main event in a calendar object, or null if it holds none. */
export function parseEvent(ics: string): IcalEvent | null {
  const events: Line[][] = [];
  let current: Line[] | null = null;
  // Alarms inside an event have their own DESCRIPTION
  let depth = 0;
  for (const line of unfold(ics)) {
    if (line.name === 'BEGIN') {
      if (line.value === 'VEVENT') {
        current = [];
      } else if (current) {
        depth++;
      }
      continue;
    }
    if (line.name === 'END') {
      if (line.value === 'VEVENT' && current) {
        events.push(current);
        current = null;
      } else if (current) {
        depth--;
      }
      continue;
    }
    if (current && depth === 0) {
      current.push(line);
    }
  }
  // Changed occurrences of a recurring event come with a RECURRENCE-ID
  const main =
    events.find((lines) => {
      return !lines.some(({ name }) => {
        return name === 'RECURRENCE-ID';
      });
    }) ?? events[0];
  if (!main) {
    return null;
  }

  const first = (name: string) => {
    return main.find((line) => {
      return line.name === name;
    });
  };
  const text = (name: string) => {
    return unescapeText(first(name)?.value ?? '');
  };
  return {
    uid: text('UID'),
    summary: text('SUMMARY'),
    description: text('DESCRIPTION'),
    location: text('LOCATION'),
    start: parseTime(first('DTSTART')),
    end: parseTime(first('DTEND')),
    repeats: Boolean(first('RRULE') || first('RDATE')),
    status: text('STATUS'),
    organizer: first('ORGANIZER') ? toPerson(first('ORGANIZER')) : null,
    attendees: main
      .filter(({ name }) => {
        return name === 'ATTENDEE';
      })
      .map(toPerson),
  };
}

function unfold(ics: string): Line[] {
  return ics
    .replace(/\r?\n[ \t]/g, '')
    .split(/\r?\n/)
    .map(parseLine)
    .filter((line): line is Line => {
      return line !== null;
    });
}

function parseLine(raw: string): Line | null {
  // The value starts at the first colon outside a quoted parameter
  let quoted = false;
  let colon = -1;
  for (let index = 0; index < raw.length; index++) {
    if (raw[index] === '"') {
      quoted = !quoted;
    } else if (raw[index] === ':' && !quoted) {
      colon = index;
      break;
    }
  }
  if (colon === -1) {
    return null;
  }
  const [name, ...paramParts] = raw.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const part of paramParts) {
    const equals = part.indexOf('=');
    if (equals > 0) {
      params[part.slice(0, equals).toUpperCase()] = part
        .slice(equals + 1)
        .replace(/^"|"$/g, '');
    }
  }
  return { name: name.toUpperCase(), params, value: raw.slice(colon + 1) };
}

function unescapeText(value: string): string {
  return value.replace(/\\([nN\\;,])/g, (_match, character: string) => {
    return character.toLowerCase() === 'n' ? '\n' : character;
  });
}

function toPerson(line: Line): IcalPerson {
  const address = line.value.replace(/^mailto:/i, '').trim();
  return {
    email: address.includes('@') ? address.toLowerCase() : null,
    name: line.params.CN || null,
  };
}

function parseTime(line: Line | undefined): IcalTime | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(
    line?.value.trim() ?? '',
  );
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second, utc] = match;
  const date = `${year}-${month}-${day}`;
  if (!hour) {
    return { local: date, date: new Date(`${date}T00:00:00Z`), allDay: true };
  }
  const wallClock = new Date(`${date}T${hour}:${minute}:${second}Z`).getTime();
  const timeZone = utc ? 'UTC' : line.params.TZID;
  return {
    local: `${date} ${hour}:${minute}`,
    date: new Date(wallClock - offsetOf(timeZone, wallClock)),
    allDay: false,
    timeZone,
  };
}

/** How far ahead of UTC a time zone is, in ms. 0 when it isn't known. */
function offsetOf(timeZone: string | undefined, wallClock: number): number {
  if (!timeZone || timeZone === 'UTC') {
    return 0;
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(wallClock));
    const part = (type: string) => {
      return Number(
        parts.find((item) => {
          return item.type === type;
        })?.value,
      );
    };
    const zoned = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
      part('second'),
    );
    return zoned - wallClock;
  } catch {
    // Outlook's own zone names aren't IANA ones
    return 0;
  }
}
