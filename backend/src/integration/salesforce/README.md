# Salesforce Integration

Indexes Accounts, Contacts, Opportunities, Cases and Leads through
Salesforce's REST API, signing in with OAuth through an External Client App
(or connected app) on the org's My Domain. Its address is the configuration's
`siteUrl`, which fills `{site}` in the sign-in URLs and is the API's host.

Each kind of record is a "project" on `IssueTrackerIntegration`
(`_base/issue-tracker.ts`), and each record an issue:

- **listProjects** keeps the kinds `/sobjects` says the user can query.
- **listIssues** describes the kind once, keeps its text-like fields (custom
  ones included), and queries them with SOQL, by `SystemModstamp` after the
  last sync, following `nextRecordsUrl`.
- **listComments** reads a Case's `CaseComment`s.

A record's body is its description, then `Label: value` for every field
that has one. The id is `salesforce:<Object>#<recordId>`, and results open
`/lightning/r/<Object>/<id>/view`.

## Tests

`test/test.spec.ts` covers the kinds listed, the SOQL, paging and case
comments against answers shaped like Salesforce's REST API reference. Not yet
tried against a real org; the manifest's `notice` says so.
