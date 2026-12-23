# Asana Integration

Indexes the tasks in Asana projects, with their comments, on
`IssueTrackerIntegration` (`_base/issue-tracker.ts`), which also syncs Jira,
GitHub, GitLab and Gitea issues.

- **listProjects** reads `/workspaces`, then each one's unarchived
  `/projects`, keeping the ones named in `projects` (by name or gid).
- **listIssues** reads `/tasks?project=<gid>&modified_since=<since>`, 100 at a
  time with Asana's `offset` token. The project's name is the task's
  `reference`, so it's searchable.
- **listComments** reads `/tasks/<gid>/stories`, keeping only `comment`
  stories. Asana doesn't count comments, so it's always asked.

The id is `asana:<projectGid>#<taskGid>`. A task in two projects is indexed
once for each.

## Tests

`test/test.spec.ts` covers project choice, paging and comments against
answers shaped like Asana's API reference. Also tested
against a real workspace on Dec 23, 2026: tasks, comments and search.
