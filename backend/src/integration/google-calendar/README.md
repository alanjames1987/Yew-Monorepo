# Google Calendar Integration

Integration for the Google Calendar API to index events from the user's
primary calendar so they're searchable.

## Installation

Use Node 22

```bash
nvm install 22 --lts
```

## Features

- Indexes every past event on the primary calendar, and future events up to `maxFutureDays` ahead (default 180), of every event type
- Every occurrence of a recurring event is its own searchable item (`singleEvents=true`)
- After the first sync, only fetches what changed (Google sync tokens)
- A human-readable date line at the top of each event's body, so searches like "dentist March" match
- Searchable by organizer and attendee names/emails
- Private and confidential events are indexed, with `visibility` kept in metadata

## Configuration

OAuth, using the backend's shared `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
(same as Gmail). In the Google Cloud project that owns that client:

1. Enable the **Google Calendar API**
2. Add the `https://www.googleapis.com/auth/calendar.events.readonly` scope to the OAuth consent screen
3. Register `${OAUTH_REDIRECT_BASE_URL}/v1/user-integration/oauth/google-calendar/callback` as a redirect URI

### Settings

Stored in `user_integration.config` (not `credentials` - the OAuth callback
replaces credentials on every reconnect). Declared with defaults in the
manifest's `config` block. There's no UI for it yet; set it with
`PATCH /v1/user-integration/:id` (`config` is replaced as a whole object).

- `maxFutureDays` - how many days ahead events are indexed (default 180)

## How syncing works

`events.list` can't sort by creation date or newest-first, so this uses
Google's sync tokens instead. State lives in `user_integration.sync_state`:
`{ syncToken, windowEnd }`.

- `start` fixes this sync's cutoff (`timeMax` = now + `maxFutureDays`) and
  picks a path:
  - **No stored token -> full sync** (`listEvents`): every page of the
    calendar up to the cutoff. The last page saves
    `{ syncToken: nextSyncToken, windowEnd: timeMax }`.
  - **Stored token -> incremental sync** (`listChanges`): only events
    created, changed or deleted since the token. Google doesn't allow
    `timeMax` with a sync token, so events starting after the cutoff are
    dropped by the integration. The last page saves the new token and
    queues `extendWindow`.
- `extendWindow` lists events between the stored `windowEnd` and the new
  cutoff - occurrences that moved into range without changing, which a sync
  token never reports - then moves `windowEnd` forward.
- A `410 Gone` (expired token) clears the state and starts a full sync.

State is only saved after the page's events are saved, so a failure
re-fetches rather than skipping anything. `events.list` returns full
events, so there is no per-event download task. On a quiet calendar a
normal poll is two API calls.

## Output

- `id`: `primary:<eventId>` (event ids are only unique per calendar; each occurrence of a recurring event has its own id)
- `timestamp`: the event's `updated` time
- `content.title`: `summary`, or `(No title)`
- `content.body`: date line, `Location:` line, then the description with HTML stripped
- `content.source`: `htmlLink`

## Known limitations

- Primary calendar only
- Cancelled events are skipped, and events edited or deleted after their first sync keep their original version in search - a limitation of the indexer for all integrations, not just this one (incremental sync already receives these changes; the indexer can't apply them yet)
- Not yet verified against the live API: that a full sync sent with `timeMax` still returns a `nextSyncToken`. If it doesn't, every sync falls back to a full sync (logged as `noSyncTokenReturned`)

## Testing

```bash
cd backend
npx jest src/integration/google-calendar
```

`test/test.ts` mocks `googleapis` with `jest.mock`, so no Google account or
credentials are needed. `test/test.spec.ts` imports it so the backend's
`pnpm run test` (which only runs `*.spec.ts`) picks it up.
