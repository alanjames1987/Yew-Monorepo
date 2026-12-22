import { parseEvent } from '../src/ical';

describe('parseEvent', () => {
  it('reads text, times in a time zone, people and repeats', () => {
    const event = parseEvent(
      [
        'BEGIN:VCALENDAR',
        'BEGIN:VTIMEZONE',
        'TZID:Europe/Lisbon',
        'END:VTIMEZONE',
        'BEGIN:VEVENT',
        'UID:abc',
        'SUMMARY:Plan the launch\\, again',
        'DESCRIPTION:Agenda:\\nbudget\\; hiring and a very long line that the',
        '  server folded',
        'LOCATION:Room 4',
        'DTSTART;TZID=Europe/Lisbon:20260701T100000',
        'DTEND;TZID=Europe/Lisbon:20260701T110000',
        'RRULE:FREQ=WEEKLY',
        'ORGANIZER;CN="Ada L":mailto:Ada@Example.com',
        'ATTENDEE;CN=Bob;PARTSTAT=ACCEPTED:mailto:bob@example.com',
        'BEGIN:VALARM',
        'DESCRIPTION:Reminder',
        'END:VALARM',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:abc',
        'RECURRENCE-ID;TZID=Europe/Lisbon:20260708T100000',
        'SUMMARY:Moved this week',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    );

    expect(event).toMatchObject({
      summary: 'Plan the launch, again',
      description:
        'Agenda:\nbudget; hiring and a very long line that the server folded',
      location: 'Room 4',
      repeats: true,
      organizer: { email: 'ada@example.com', name: 'Ada L' },
      attendees: [{ email: 'bob@example.com', name: 'Bob' }],
      start: {
        local: '2026-07-01 10:00',
        timeZone: 'Europe/Lisbon',
        allDay: false,
      },
    });
    // Lisbon is an hour ahead of UTC in summer
    expect(event.start.date.toISOString()).toBe('2026-07-01T09:00:00.000Z');
  });

  it('reads all-day and UTC times, and finds no event in a to-do', () => {
    const allDay = parseEvent(
      'BEGIN:VEVENT\nSUMMARY:Holiday\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20261227\nEND:VEVENT',
    );
    const utc = parseEvent(
      'BEGIN:VEVENT\nDTSTART:20261224T180000Z\nEND:VEVENT',
    );

    expect(allDay.start).toMatchObject({ local: '2026-12-24', allDay: true });
    expect(utc.start.date.toISOString()).toBe('2026-12-24T18:00:00.000Z');
    expect(parseEvent('BEGIN:VTODO\nSUMMARY:Buy milk\nEND:VTODO')).toBeNull();
  });
});
