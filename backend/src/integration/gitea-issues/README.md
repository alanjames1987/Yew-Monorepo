# Gitea Issues Integration

Indexes issues with their comments. One issue is one result, and clicking it
opens the issue.

`src/main.ts` only lists projects, issues and comments. The tasks, identity
(`gitea-issues:<project>#<number>`), refreshing and deletions are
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

## Gitea

- A server can use a smaller page size than requested, so the last page is the
  first empty one.
- Comments aren't paged.

## Tests

`test/test.spec.ts` covers the requests and mapping. The integration was also
run against a real Gitea 28.5 server: adding, commenting, closing, deleting an
issue and deleting a repository.
