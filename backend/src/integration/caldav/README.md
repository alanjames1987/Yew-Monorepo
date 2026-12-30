# CalDAV Calendar Integration

Indexes the events of any CalDAV server (iCloud, Fastmail, Mailbox.org,
Radicale, Baikal, SOGo...) with a login and an app password. Microsoft 365
has no CalDAV; that's the Microsoft Outlook Calendar integration.

The sync is the one Nextcloud Calendar uses, shared in
`_base/caldav-calendar.ts`, over the CalDAV client in `_base/caldav.ts` and
the iCalendar reader in `_base/ical.ts`:

```
start -> listEvents (one per calendar) -> readEvents (50 per task)
```

- **start** finds the calendars, keeps the ones named in `calendars`, and
  removes the events of calendars no longer listed. Calendars that can't
  hold events (task lists) are skipped.
- **listEvents** lists a calendar's events with their etags, queues the
  changed ones and removes the missing ones.
- **readEvents** reads them with a `calendar-multiget` `REPORT`.

## Finding the Calendars

`findCalendarHome` (`_base/caldav.ts`) follows RFC 6764: it asks the address
given for `current-user-principal` (or `calendar-home-set`), falls back to
`/.well-known/caldav`, then asks the principal for its `calendar-home-set`.
The home can be on another server, as iCloud's is, so tasks carry the
calendars' origin. Each task finds the home again; it's three small
requests.

## Content

The same as Nextcloud Calendar's: the summary, a `When:` line in the event's
time zone, the location and description, the organizer and attendees as
identities. A repeating event is one result, at its first occurrence. The
id is `caldav:<event path>`, which starts with its calendar's path. Results
open `webUrl` when it's set, or else the server address: CalDAV has no
standard link to an event.

## Tests

`test/test.spec.ts` runs syncs against a fake server found the long way
(no principal at the address, a `/.well-known/caldav` redirect, a principal
with an email address in its path, and calendars on another server). The
sync was also run against a real Radicale 3.9.4: discovery, a task list, a
file name with a space, time zones, all-day and repeating events, and an
edit, a deletion, a new event and a deleted calendar between syncs.
