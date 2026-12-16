# Google Calendar Integration

Indexes the events on the account's primary calendar through the Google
Calendar API (`googleapis`). Every occurrence of a recurring event is its own
result (`singleEvents: true`), and clicking one opens the event in Google
Calendar.

## Task Flow

```
start -> listEvents (full sync)          -> listEvents (next page)
      -> listChanges (incremental sync)  -> listChanges (next page)
                                         -> extendWindow -> extendWindow (next page)
```

- **start** fixes this sync's cutoff, `timeMax` = now + `maxFutureDays`,
  and runs one of these inline:
  - **listEvents** when there's no stored `syncToken` and `windowEnd`, or on
    a force re-sync: every event up to the cutoff, every event type, no
    `timeMin`.
  - **listChanges** otherwise: only events created, changed or deleted
    since the stored `syncToken`.
- **listEvents** pages through `events.list` (2,500 per page). The last page
  saves `{ syncToken: nextSyncToken, windowEnd: timeMax }`.
- **listChanges** pages through `events.list` with the sync token. Google
  doesn't accept `timeMax` with a sync token, so events starting at or after
  the cutoff are dropped by the integration. The last page saves the new
  `syncToken` (keeping the old one if Google omits it) and queues
  `extendWindow` when the stored `windowEnd` is before the new cutoff.
- **extendWindow** lists events between the stored `windowEnd` and the new
  cutoff, which picks up occurrences that moved into range without changing
  (a sync token never reports those). The last page saves `windowEnd`.

`events.list` returns whole events, so there's no per-event download task.
On a quiet calendar a normal poll costs two API calls.

## Sync State

`sync_state` holds `{ syncToken, windowEnd }`. A `410 Gone` from
`listChanges` (expired token) saves `{ syncToken: null, windowEnd: null }`
and queues a full `listEvents`. If a full sync gets no `nextSyncToken`, it
logs `noSyncTokenReturned` and the next sync is another full sync.

State is applied only after the page's output is saved, so a crash
re-fetches rather than skips.

## Identity

The external id is `primary:<eventId>`; event ids are only unique per
calendar, and each occurrence of a recurring event has its own id. The
timestamp is the event's `updated` time.

## Content

- `title`: `summary`, or `(No title)`.
- `body`: a human-readable date line (`formatDateLine`, for example
  `Tuesday, March 3, 2026, 2:00 PM to 3:00 PM (America/Los_Angeles)`), a
  `Location:` line, then the description with HTML stripped, capped at
  50,000 characters.
- `source`: `htmlLink`.
- `identities`: the organizer as `organizer` and other attendees as
  `participant`, each email lowercased plus a second entry for the display
  name.
- `metadata`: ids, status, `visibility`, start and end, `allDay`, organizer,
  creator, attendees with response status, `recurringEventId`,
  `conferenceUri`, `eventType` and more.

`toSearchableText` adds organizer and attendee names and emails. Private and
confidential events are indexed like any other.

## Updates and Deletes

A cancelled event (`status: 'cancelled'`, which a sync token reports for
deleted events) emits `deleted: true` and the saved row is removed. A
changed event comes back from `listChanges` and is reconciled, so its row is
updated in place. A force re-sync re-walks the whole window, and every
event is reconciled again.

## Settings

`maxFutureDays` (default 180, a positive whole number) is read from
`user_integration.config`, falling back to the manifest's `config` block.
The add form doesn't show it; set it through the API
(`PATCH /v1/user-integration/:id` with `config`).

## Authentication

OAuth 2.0 (`authType: "oauth"`). Each user brings their own Google OAuth
client: `configFlow` asks for `clientId` and `clientSecret`, which are saved
in that user's `integration_config` and reach the integration as
`__integrationConfig`. Without them, `generateAuthorizationUrl()` and
`exchangeCodeForTokens()` throw. The backend's `GOOGLE_CLIENT_ID` isn't used
by this integration.

The OAuth flow (`/v1/user-integration/oauth/google-calendar/authorize` and
`/callback`) asks for `https://www.googleapis.com/auth/calendar.events.readonly`.
`validateAuthentication()` lists one event from the primary calendar.

On a 401 or `invalid_grant`, `listEventsPage` refreshes once through
`credentialService.getOAuthCredentials()` and retries; if that fails, the
poller marks the integration for reauth. Any other API error (except the 410
above) is logged and the task ends with no output; the next poll tries
again.

## Limits

Primary calendar only. Other calendars on the account aren't read.

## Tests

```bash
cd backend
npx jest src/integration/google-calendar
```

`test/test.ts` (run by `test.spec.ts`) mocks `googleapis`, so no Google
account is needed. `test/to-content.spec.ts` covers content mapping.
`backend/test/v1/user-integration-content/google-calendar-reconciliation.e2e-spec.ts`
checks that cancelled events are deleted and changed events update in place,
against a real database.
