# Zendesk Integration

Indexes Zendesk Support tickets and their comments on `IssueTrackerIntegration`
(`_base/issue-tracker.ts`), with every ticket in one "project", `tickets`.

- **listProjects** checks the login with `/users/me.json`.
- **listIssues** reads `/incremental/tickets/cursor.json` from `start_time`
  (0 for a full listing), 1,000 at a time, with users sideloaded. It's the only
  list that includes archived tickets, and it needs an admin. Tickets with
  status `deleted` are left out, so the weekly full listing removes them.
- **listComments** reads `/tickets/<id>/comments.json` by cursor, and drops
  the first comment, which is the description.

Signs in with an OAuth client the admin creates: `ZendeskClient` asks
`/oauth/tokens` for a token by the client credentials grant (scope `read`)
and sends it as `Bearer`. Zendesk gives no refresh token, so it asks again a
minute before the token runs out. API tokens stop working on April 30, 2027.
A wrong ID or secret answers 401 `invalid_client`, which shows Needs re-auth.
Results open `/agent/tickets/<id>`.

The export allows 10 requests a minute; its 429s carry `Retry-After`, which
the poller honours.

## Tests

`test/test.spec.ts` covers the token request and renewal, a wrong secret, paging, deleted tickets and comments
against answers shaped like Zendesk's API reference. Also tested against a real
account on Dec 23, 2026: tickets, comments, internal notes, edits, deletes and
search.
