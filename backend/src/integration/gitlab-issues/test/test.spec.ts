import { GitLabIssuesIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// Answers copied from the real API, and its documentation for notes. Syncing itself is tested in
// _base/issue-tracker.spec.ts.

describe('GitLabIssuesIntegration', () => {
  let answers: Record<string, unknown>;
  let requests: string[];
  let headers: Headers;

  beforeEach(() => {
    answers = {
      '/api/v4/projects': [{ path_with_namespace: 'octo/app' }],
      '/api/v4/projects/Octo%2FApp': { path_with_namespace: 'octo/app' },
      '/api/v4/projects/octo%2Fapp/issues': [
        {
          title: 'Login fails',
          state: 'closed',
          created_at: '2026-11-16T09:12:12Z',
          updated_at: '2026-12-20T03:07:04Z',
          iid: 7,
          description: 'It broke',
          web_url: 'https://example.com/7',
          labels: ['bug'],
          author: { username: 'ada', name: 'Ada L' },
          assignees: [],
          user_notes_count: 1,
        },
      ],
      '/api/v4/projects/octo%2Fapp/issues/7/notes': [
        {
          author: { username: 'bob', name: 'Bob' },
          body: 'changed the description',
          system: true,
        },
        {
          author: { username: 'bob', name: 'Bob' },
          body: 'Fixed in 1.2',
          system: false,
        },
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
    const result = await new GitLabIssuesIntegration({
      apiToken: 'secret',
    }).runTask(new IssueTrackerTask('start'));

    expect(
      result.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['octo/app']);
    expect(headers.get('PRIVATE-TOKEN')).toBe('secret');
  });

  it('uses the chosen projects, and skips one that does not exist', async () => {
    const start = (projects: string) => {
      return new GitLabIssuesIntegration({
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
      new GitLabIssuesIntegration({
        apiToken: 'secret',
        projects: 'octo/typo',
      }).validateAuthentication(),
    ).resolves.toBe(false);
  });

  it('indexes an issue with its comments', async () => {
    const result = await new GitLabIssuesIntegration({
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
      'https://gitlab.com/api/v4/projects/octo%2Fapp/issues?scope=all&order_by=created_at&sort=asc&per_page=50&page=1&updated_after=2026-12-20T00%3A00%3A00.000Z',
    );
    expect(result.output).toHaveLength(1);
    expect(result.output[0]).toMatchObject({
      id: 'gitlab-issues:octo/app#7',
      timestamp: new Date('2026-12-20T03:07:04Z'),
      searchableText:
        'Login fails It broke\n\nBob: Fixed in 1.2 octo/app#7 bug Ada L ada',
      content: {
        title: 'Login fails',
        source: 'https://example.com/7',
        metadata: { state: 'closed', commentCount: 1 },
        identities: [
          { value: 'ada l', role: 'sender' },
          { value: 'ada', role: 'sender' },
          { value: 'bob', role: 'participant' },
        ],
      },
    });
  });
});
