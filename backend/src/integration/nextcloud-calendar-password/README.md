# Nextcloud Calendar - Password Integration

Indexes the events in Nextcloud calendars over CalDAV, signing in with a login
name and an app password. It doesn't need the Calendar app. A Login Flow v2
version would be a separate integration.

```
start -> listEvents (one per calendar) -> readEvents (50 per task)
```

- **start** finds the calendars under `/remote.php/dav/calendars/<user>/`
  (`PROPFIND`, depth 1) that can hold `VEVENT`s, keeps the ones named in
  `calendars`, and removes events of calendars no longer listed.
- **listEvents** lists a calendar's `.ics` objects with their etags, queues
  the changed ones and removes the missing ones.
- **readEvents** reads them with a `calendar-multiget` `REPORT`.

The sync is shared with the CalDAV integration (`_base/caldav-calendar.ts`);
this integration only says where the calendars are and where results open.
`_base/caldav.ts` speaks the XML (fast-xml-parser, namespaces dropped, hrefs
compared decoded). `_base/ical.ts` reads the few fields worth searching from the
main `VEVENT`, ignoring alarms and changed occurrences; times with a `TZID` are
turned into UTC with `Intl`. A repeating event is one result, at its first
occurrence.

The id is `nextcloud-calendar:<event path>`, which starts with its calendar's
path. Results open that day in the Calendar app, which has no link to a single
event.

## Tests

`_base/ical.spec.ts` covers the iCalendar reader; `test/test.spec.ts` runs
syncs against a fake CalDAV server. The sync was also run against a real
Nextcloud 35.0.4: new, edited and deleted events, a deleted calendar, a task
list (skipped), the birthdays calendar, time zones, all-day and repeating
events, and the calendar filter.
