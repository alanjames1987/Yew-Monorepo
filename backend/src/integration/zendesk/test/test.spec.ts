import { ZendeskIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// Answers shaped like Zendesk's API reference. Syncing itself is tested in
// _base/issue-tracker.spec.ts.

describe('ZendeskIntegration', () => {
  let requests: Request[];

  beforeEach(() => {
    requests = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      requests.push(new Request(url, init));
      const users = [
        { id: 1, name: 'Ada L', email: 'ada@example.com' },
        { id: 2, name: 'Bob', email: 'bob@example.com' },
      ];
      if (url.pathname === '/api/v2/users/me.json') {
        return Response.json({ user: users[0] });
      }
      if (url.pathname === '/api/v2/incremental/tickets/cursor.json') {
        const first = !url.searchParams.get('cursor');
        return Response.json({
          tickets: first
            ? [
                {
                  id: 41,
                  subject: 'Cannot log in',
                  description: 'Safari only',
                  status: 'solved',
                  tags: ['login'],
                  requester_id: 1,
                  assignee_id: 2,
                  created_at: '2026-12-01T00:00:00Z',
                  updated_at: '2026-12-20T00:00:00Z',
                },
                {
                  id: 42,
                  subject: 'Spam',
                  description: '',
                  status: 'deleted',
                  created_at: '2026-12-01T00:00:00Z',
                  updated_at: '2026-12-20T00:00:00Z',
                },
              ]
            : [],
          users,
          after_cursor: first ? 'MTU3' : null,
          end_of_stream: !first,
        });
      }
      if (url.pathname === '/api/v2/tickets/41/comments.json') {
        const first = !url.searchParams.get('page[after]');
        return Response.json({
          comments: first
            ? [
                {
                  author_id: 1,
                  body: 'Safari only',
                  plain_body: 'Safari only',
                },
                {
                  author_id: 2,
                  body: '<p>Try again</p>',
                  plain_body: 'Try again',
                },
              ]
            : [{ author_id: 1, body: 'Works now', plain_body: 'Works now' }],
          users,
          meta: { has_more: first, after_cursor: first ? 'c2' : null },
        });
      }
      return Response.json({ error: 'RecordNotFound' }, { status: 404 });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const zendesk = () => {
    return new ZendeskIntegration({
      siteUrl: 'http://acme.zendesk.com/agent/tickets/1',
      email: 'ada@example.com',
      apiToken: 'secret',
    });
  };

  it('signs in with the token, and has one list of tickets', async () => {
    const result = await zendesk().runTask(new IssueTrackerTask('start'));

    expect(requests[0].url).toBe(
      'https://acme.zendesk.com/api/v2/users/me.json',
    );
    expect(requests[0].headers.get('Authorization')).toBe(
      `Basic ${Buffer.from('ada@example.com/token:secret').toString('base64')}`,
    );
    expect(
      result.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['tickets']);
  });

  it('indexes tickets with their comments, and removes deleted ones', async () => {
    const result = await zendesk().runTask(
      new IssueTrackerTask('listIssues', {
        project: 'tickets',
        page: 1,
        startedAt: '2026-12-21T00:00:00.000Z',
        since: '2026-12-20T00:00:00.000Z',
      }),
    );

    const listing = new URL(requests[0].url);
    expect(listing.searchParams.get('start_time')).toBe('1797724800');
    expect(listing.searchParams.get('include')).toBe('users');
    expect(listing.searchParams.get('per_page')).toBe('1000');
    expect(result.output).toHaveLength(2);
    expect(result.output[0]).toMatchObject({
      id: 'zendesk:tickets#42',
      deleted: true,
    });
    expect(result.output[1]).toMatchObject({
      id: 'zendesk:tickets#41',
      content: {
        title: 'Cannot log in',
        source: 'https://acme.zendesk.com/agent/tickets/41',
        metadata: { state: 'solved' },
      },
    });
    expect(result.output[1].content.body).toContain('Bob: Try again');
    expect(result.output[1].content.body).toContain('Ada L: Works now');
    expect(result.output[1].content.body.match(/Safari only/g)).toHaveLength(1);
    expect(result.tasks[0].payload).toMatchObject({
      page: 2,
      pageToken: 'MTU3',
    });
  });
});
