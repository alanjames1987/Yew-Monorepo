import { JiraIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// Answers shaped like Jira Cloud's REST API v3 reference. Syncing itself is
// tested in _base/issue-tracker.spec.ts.

const issue = (key: string, fields: Record<string, unknown> = {}) => {
  return {
    key,
    fields: {
      summary: `Summary of ${key}`,
      status: { name: 'In Progress' },
      labels: ['backend'],
      reporter: { displayName: 'Ada L', emailAddress: 'ada@example.com' },
      assignee: { displayName: 'Bob' },
      created: '2026-12-01T10:00:00.000+0100',
      updated: '2026-12-20T10:00:00.000+0100',
      comment: { total: 1 },
      ...fields,
    },
    renderedFields: { description: '<p>Login <b>fails</b></p>' },
  };
};

describe('JiraIntegration', () => {
  let requests: URL[];
  let headers: Headers;

  beforeEach(() => {
    requests = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      requests.push(url);
      headers = new Headers(init.headers);
      const path = url.pathname.replace('/rest/api/3', '');
      if (path === '/project/search') {
        const keys = url.searchParams.get('keys')?.split(',') ?? ['APP', 'OPS'];
        return Response.json({
          values: keys
            .filter((key) => {
              return ['APP', 'OPS'].includes(key);
            })
            .map((key) => {
              return { key };
            }),
          isLast: true,
        });
      }
      if (path === '/search/jql') {
        const isFirst = !url.searchParams.get('nextPageToken');
        return Response.json(
          isFirst
            ? { issues: [issue('APP-1')], nextPageToken: 'token-2' }
            : { issues: [issue('APP-2', { comment: { total: 0 } })] },
        );
      }
      if (path === '/issue/APP-1/comment') {
        return Response.json({
          comments: [
            {
              author: { displayName: 'Bob' },
              renderedBody: '<p>Fixed in <a href="https://x">1.2</a></p>',
            },
          ],
          total: 1,
        });
      }
      return Response.json({ errorMessages: ['Not found'] }, { status: 404 });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function jira(credentials: Record<string, unknown> = {}) {
    return new JiraIntegration({
      siteUrl: 'acme.atlassian.net/jira/software/projects',
      email: 'ada@example.com',
      apiToken: 'secret',
      ...credentials,
    });
  }

  it('signs in with the email and API token', async () => {
    const result = await jira().runTask(new IssueTrackerTask('start'));

    expect(requests[0].origin).toBe('https://acme.atlassian.net');
    expect(headers.get('Authorization')).toBe(
      `Basic ${Buffer.from('ada@example.com:secret').toString('base64')}`,
    );
    expect(
      result.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['APP', 'OPS']);
  });

  it('fails for a project that does not exist', async () => {
    await expect(
      jira({ projects: 'app, nope' }).runTask(new IssueTrackerTask('start')),
    ).rejects.toThrow("Jira has no project NOPE, or you can't see it");
  });

  it('reads issues page by page, with their comments', async () => {
    const first = await jira().runTask(
      new IssueTrackerTask('listIssues', {
        project: 'APP',
        page: 1,
        startedAt: new Date().toISOString(),
        since: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
      }),
    );

    expect(requests[0].searchParams.get('jql')).toBe(
      'project = "APP" AND updated >= -91m ORDER BY created ASC',
    );
    expect(first.output[0]).toMatchObject({
      id: 'jira:APP#1',
      searchableText:
        'Summary of APP-1 Login fails\n\nBob: Fixed in 1.2 APP-1 backend',
      content: {
        source: 'https://acme.atlassian.net/browse/APP-1',
        metadata: { reference: 'APP-1', state: 'In Progress' },
        identities: [
          { value: 'ada@example.com', role: 'sender' },
          { value: 'ada l', role: 'sender' },
          { value: 'bob', role: 'participant' },
        ],
      },
    });
    expect(first.tasks[0].payload).toMatchObject({
      page: 2,
      pageToken: 'token-2',
    });

    const second = await jira().runTask(first.tasks[0]);
    expect(second.output[0].id).toBe('jira:APP#2');
  });
});
