import { ZendeskIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// Answers shaped like Zendesk's API reference. Syncing itself is tested in
// _base/issue-tracker.spec.ts.

describe('ZendeskIntegration', () => {
  let requests: Request[];
  let tokensGiven: number;
  let tokenLifetime: number | null;

  beforeEach(() => {
    requests = [];
    tokensGiven = 0;
    tokenLifetime = 1800;
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      requests.push(new Request(url, init));
      const users = [
        { id: 1, name: 'Ada L', email: 'ada@example.com' },
        { id: 2, name: 'Bob', email: 'bob@example.com' },
      ];
      if (url.pathname === '/oauth/tokens') {
        const body = JSON.parse(String(init?.body));
        return body.client_secret === 'secret'
          ? Response.json({
              access_token: `token-${++tokensGiven}`,
              token_type: 'bearer',
              scope: 'read',
              expires_in: tokenLifetime,
            })
          : Response.json(
              {
                error: 'invalid_client',
                error_description: 'Client authentication failed',
              },
              { status: 401 },
            );
      }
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

  const zendesk = (clientSecret = 'secret') => {
    return new ZendeskIntegration({
      siteUrl: 'http://acme.zendesk.com/agent/tickets/1',
      clientId: 'yew_search',
      clientSecret,
    });
  };

  const apiRequests = () => {
    return requests.filter((request) => {
      return new URL(request.url).pathname.startsWith('/api/v2/');
    });
  };

  it('signs in with the OAuth client, and has one list of tickets', async () => {
    const result = await zendesk().runTask(new IssueTrackerTask('start'));

    expect(requests[0].url).toBe('https://acme.zendesk.com/oauth/tokens');
    expect(requests[0].method).toBe('POST');
    expect(JSON.parse(await requests[0].text())).toEqual({
      grant_type: 'client_credentials',
      client_id: 'yew_search',
      client_secret: 'secret',
      scope: 'read',
    });
    expect(requests[1].url).toBe(
      'https://acme.zendesk.com/api/v2/users/me.json',
    );
    expect(requests[1].headers.get('Authorization')).toBe('Bearer token-1');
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

    // One token for the whole task
    expect(tokensGiven).toBe(1);
    expect(
      apiRequests().every((request) => {
        return request.headers.get('Authorization') === 'Bearer token-1';
      }),
    ).toBe(true);
    const listing = new URL(apiRequests()[0].url);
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

  it('asks for a new token when the last one ran out', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-21T00:00:00Z') });
    try {
      const integration = zendesk();
      await integration.runTask(new IssueTrackerTask('start'));
      jest.setSystemTime(new Date('2026-12-21T00:29:30Z'));
      await integration.runTask(new IssueTrackerTask('start'));

      expect(tokensGiven).toBe(2);
      expect(apiRequests()[1].headers.get('Authorization')).toBe(
        'Bearer token-2',
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps a token that never runs out', async () => {
    tokenLifetime = null;
    const integration = zendesk();
    await integration.runTask(new IssueTrackerTask('start'));
    await integration.runTask(new IssueTrackerTask('start'));

    expect(tokensGiven).toBe(1);
  });

  it('fails with 401 when the secret is wrong, which asks for new settings', async () => {
    await expect(
      zendesk('wrong').runTask(new IssueTrackerTask('start')),
    ).rejects.toMatchObject({
      status: 401,
      response: { data: { error: 'invalid_client' } },
    });
    expect(apiRequests()).toHaveLength(0);
  });
});
