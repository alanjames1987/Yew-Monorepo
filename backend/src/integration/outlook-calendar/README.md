# Microsoft Outlook Calendar Integration

Indexes the events on the account's default Outlook or Microsoft 365
calendar through Microsoft Graph, signing in with OAuth like Outlook mail
(`_base/oauth.ts`, `_base/microsoft.ts`) and asking only for `Calendars.Read`.
Microsoft 365 has no CalDAV, so Graph is the only way in.

```
start -> listEvents (one per page)
```

- **start** works out the window and runs the first `listEvents` inline.
- **listEvents** reads `me/calendarView/delta`, 100 events a page
  (`Prefer: odata.maxpagesize`). A calendar view expands recurring events,
  so each occurrence is its own result, like Google Calendar's
  `singleEvents`.

## The Window

A calendar view needs a start and an end, and Graph keeps them in the delta
link, so they can't change afterwards. The window starts ten years before
the first sync and ends `maxFutureDays` (default 180) plus 30 days ahead.
The sync state holds `{ deltaLink, windowStart, windowEnd }`.

When `maxFutureDays` from now passes `windowEnd`, about once a month, the
old delta link is read one last time, so deletions in it aren't missed, and
the calendar is listed again up to a new `windowEnd`. Only events whose
`changeKey` changed are saved in that listing.

## Updates and Deletes

Items with `@removed` are deleted, and so are cancelled meetings
(`isCancelled`), as Google Calendar does. Graph also reports events outside
the window as `@removed`; only ones that were saved are deleted.

A forgotten delta link (410, or a 4xx with `syncStateNotFound`) lists the
calendar again, saving only events whose `changeKey` changed. An event
deleted while the link was forgotten stays until a forced resync.

## Content

- `title`: the subject, or `(No title)`.
- `body`: a `When:` line, a `Location:` line, then the body with HTML
  stripped. Times are shown in the zone the event was made in
  (`originalStartTimeZone`); Outlook's Windows zone names are turned into
  IANA ones for the common zones, and anything else is shown in UTC.
- `source`: `webLink`.
- `identities`: the organizer as `organizer` and the other attendees as
  `participant`, by email and name.
- `metadata`: start and end in UTC, `allDay`, the zone, location, organizer,
  attendees, `type`, `seriesMasterId`, `showAs`, `sensitivity`, the online
  meeting's join link and `changeKey`.

The id is `outlook-calendar:<eventId>`; each occurrence has its own id. The
timestamp is `lastModifiedDateTime`.

## Tests

`test/test.spec.ts` runs syncs against a fake calendar answering like
Graph's API reference: paging, delta changes and cancellations, moving the
window, an expired delta link and the days-ahead setting. Not yet tried
against a real account; the manifest's `notice` says so.
