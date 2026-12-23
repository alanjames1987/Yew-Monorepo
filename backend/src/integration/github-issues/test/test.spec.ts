import { GitHubIssuesIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// Answers copied from the real API. Syncing itself is tested in
// _base/issue-tracker.spec.ts.

describe('GitHubIssuesIntegration', () => {
  let answers: Record<string, unknown>;
  let requests: string[];
  let headers: Headers;

  beforeEach(() => {
    answers = {
      '/user/repos': [
        { full_name: 'octo/app', has_issues: true },
        { full_name: 'octo/docs', has_issues: false },
      ],
      '/repos/Octo/App': { full_name: 'octo/app', has_issues: true },
      '/repos/octo/app/issues': [
        {
          title: 'Login fails',
          state: 'closed',
          created_at: '2026-11-16T09:12:12Z',
          updated_at: '2026-12-20T03:07:04Z',
          number: 7,
          body: 'It broke',
          html_url: 'https://example.com/7',
          labels: [{ name: 'bug' }],
          user: { login: 'ada' },
          assignees: [{ login: 'bob' }],
          comments: 1,
        },
        {
          title: 'Login fails',
          state: 'closed',
          created_at: '2026-11-16T09:12:12Z',
          updated_at: '2026-12-20T03:07:04Z',
          number: 8,
          body: 'It broke',
          html_url: 'https://example.com/7',
          labels: [{ name: 'bug' }],
          user: { login: 'ada' },
          assignees: [{ login: 'bob' }],
          comments: 1,
          pull_request: {},
        },
      ],
      '/repos/octo/app/issues/7/comments': [
        { user: { login: 'bob' }, body: 'Fixed in 1.2' },
      ],
    };
    requests = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      requests.push(String(input));
      headers = new Headers(init.headers);
      const answer = answers[url.pathname];
      if (!answer) {
        return Response.json({ message: 'Not Found' }, { status: 404 });
      }
      const isFirstPage = (url.searchParams.get('page') ?? '1') === '1';
      return Response.json(Array.isArray(answer) && !isFirstPage ? [] : answer);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lists the projects that have issues', async () => {
    const result = await new GitHubIssuesIntegration({
      apiToken: 'secret',
    }).runTask(new IssueTrackerTask('start'));

    expect(
      result.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['octo/app']);
    expect(headers.get('Authorization')).toBe('Bearer secret');
  });

  it('uses the chosen projects, and skips one that does not exist', async () => {
    const start = (projects: string) => {
      return new GitHubIssuesIntegration({
        apiToken: 'secret',
        projects,
      }).runTask(new IssueTrackerTask('start'));
    };

    const result = await start(' /Octo/App/ ');
    expect(result.tasks[0].payload.project).toBe('octo/app');
    // Deleted since it was chosen: the rest still sync
    const withMissing = await start('octo/gone, Octo/App');
    expect(
      withMissing.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['octo/app']);
    // A wrong name still fails the check when the integration is saved
    await expect(
      new GitHubIssuesIntegration({
        apiToken: 'secret',
        projects: 'octo/typo',
      }).validateAuthentication(),
    ).resolves.toBe(false);
  });

  it('indexes an issue with its comments', async () => {
    const result = await new GitHubIssuesIntegration({
      apiToken: 'secret',
    }).runTask(
      new IssueTrackerTask('listIssues', {
        project: 'octo/app',
        page: 1,
        startedAt: '2026-12-21T00:00:00.000Z',
        since: '2026-12-20T00:00:00.000Z',
      }),
    );

    expect(requests[0]).toBe(
      'https://api.github.com/repos/octo/app/issues?state=all&sort=created&direction=asc&per_page=50&page=1&since=2026-12-20T00%3A00%3A00.000Z',
    );
    expect(result.output).toHaveLength(1);
    expect(result.output[0]).toMatchObject({
      id: 'github-issues:octo/app#7',
      timestamp: new Date('2026-12-20T03:07:04Z'),
      searchableText:
        'Login fails It broke\n\nbob: Fixed in 1.2 octo/app#7 bug ada bob',
      content: {
        title: 'Login fails',
        source: 'https://example.com/7',
        metadata: { state: 'closed', commentCount: 1 },
        identities: [
          { value: 'ada', role: 'sender' },
          { value: 'bob', role: 'participant' },
        ],
      },
    });
  });
});
