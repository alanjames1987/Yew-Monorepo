# Zendesk Integration

Indexes Zendesk Support tickets and their comments on `IssueTrackerIntegration`
(`_base/issue-tracker.ts`), with every ticket in one "project", `tickets`.

- **listProjects** checks the login with `/users/me.json`.
- **listIssues** reads `/incremental/tickets/cursor.json` from `start_time`
  (0 for a full listing), 100 at a time, with users sideloaded. It's the only
  list that includes archived tickets, and it needs an admin. Tickets with
  status `deleted` are left out, so the weekly full listing removes them.
- **listComments** reads `/tickets/<id>/comments.json` by cursor, and drops
  the first comment, which is the description.

Signs in with `<email>/token:<api token>` as Basic auth. Results open
`/agent/tickets/<id>`.

The export allows 10 requests a minute; its 429s carry `Retry-After`, which
the poller honours.

## Tests

`test/test.spec.ts` covers the login, paging, deleted tickets and comments
against answers shaped like Zendesk's API reference. Not yet tried against a
real account; the manifest's `notice` says so.
