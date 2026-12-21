# GitLab Issues Integration

Indexes issues with their comments. One issue is one result, and clicking it
opens the issue.

`src/main.ts` only lists projects, issues and comments. The tasks, identity
(`gitlab-issues:<project>#<number>`), refreshing and deletions are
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

## GitLab

- Projects are identified by path, URL-encoded in requests.
- System notes ("changed the description") are left out of the comments.

## Tests

`test/test.spec.ts` covers the requests and mapping. Listing issues was also
run against public projects on gitlab.com. Tokens, project listing and notes
haven't been tried for real; the manifest's `notice` says so.
