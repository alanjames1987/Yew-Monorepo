# Jira Integration

Indexes Jira Cloud issues with their comments. One issue is one result, and
clicking it opens the issue. Marked `"edition": "enterprise"`.

`src/main.ts` only lists projects, issues and comments. The tasks, identity
(`jira:<projectKey>#<number>`), refreshing and deletions are
`IssueTrackerIntegration` (`_base/issue-tracker.ts`), shared with GitHub,
GitLab and Gitea.

## Jira

- Signs in with Basic auth, email and API token (`_base/atlassian.ts`).
- Issues come from `GET /rest/api/3/search/jql`, which pages with
  `nextPageToken`. The JQL orders by creation, so pages don't shift.
- "Updated since" is written as `updated >= -<minutes>m`, because JQL reads
  absolute dates in the user's time zone.
- Descriptions and comments are asked for as HTML (`renderedFields`,
  `renderedBody`), and turned into text with `htmlToText`.
- The issue key (`APP-12`) is the `reference`.

## Tests

`test/test.spec.ts` covers the requests and mapping against answers shaped
like Jira Cloud's REST API v3 reference. Not yet tried against a real site; the
manifest's `notice` says so. Data Center isn't supported:
`/rest/api/3/search/jql` is Cloud only.
