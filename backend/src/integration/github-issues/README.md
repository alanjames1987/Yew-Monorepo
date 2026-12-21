# GitHub Issues Integration

Indexes issues with their comments. One issue is one result, and clicking it
opens the issue.

`src/main.ts` only lists projects, issues and comments. The tasks, identity
(`github-issues:<project>#<number>`), refreshing and deletions are
`IssueTrackerIntegration` (`_base/issue-tracker.ts`), shared by the GitHub,
GitLab and Gitea integrations.

```
start -> listIssues (per project) -> listIssues (next page)
                                  -> removeMissingIssues (after a full listing)
```

`start` asks for issues updated since the last sync, or for every issue on the
first sync, once a week, and when a re-sync is forced. Times overlap by five
minutes, in case the server's clock differs; the saved `modifiedDate` keeps
unchanged issues from being read twice.

## GitHub

- The issues endpoint also returns pull requests, which are left out.
- A used-up rate limit is a 403 or 429 with `x-ratelimit-reset`. `ApiClient`
  turns that into a `retry-after` the poller waits for.
- With `serverUrl` set, the API is at `<serverUrl>/api/v3`.

## Tests

`test/test.spec.ts` covers the requests and mapping. Reading issues and
comments was also run against public repositories on github.com. Tokens and
`/user/repos` haven't been tried for real; the manifest's `notice` says so.
