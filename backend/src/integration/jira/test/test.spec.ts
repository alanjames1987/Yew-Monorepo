import { JiraIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';
import { ApiError } from '../../_base/http';
import { BaseContent, ContentState } from '../../_base/main';

// A fake Jira Cloud that answers the way the real REST API v3 does, so a test
// fails when we ask it for the wrong thing:
// - It returns only the fields asked for, and renders only those. The plain
//   description is Atlassian Document Format, not text.
// - /search/jql pages with nextPageToken and may return fewer than asked.
// - The comment list in an issue's fields is always empty; comments come
//   from /issue/{key}/comment, 100 at most a page.
// - "updated >= -Nm" filters by the minutes since now.
// Syncing in general is tested in _base/issue-tracker.spec.ts.

const EMAIL = 'ada@example.com';
const TOKEN = 'secret';
const ADA = { displayName: 'Ada L', emailAddress: 'ada@example.com' };
const BOB = { displayName: 'Bob' };

interface FakeComment {
  author: { displayName: string; emailAddress?: string };
  html: string;
}

interface FakeIssue {
  key: string;
  summary: string;
  descriptionHtml: string | null;
  status: string;
  labels: string[];
  reporter: typeof ADA | null;
  assignee: typeof BOB | null;
  created: string;
  updated: string;
  comments: FakeComment[];
}

class FakeJira {
  projects: Record<string, FakeIssue[]> = {};
  // Jira may return fewer issues than maxResults
  issuePageCap = 50;
  projectPageCap = 50;
  requests: URL[] = [];
  failNext: { status: number; headers?: Record<string, string> } | null = null;

  addIssue(project: string, overrides: Partial<FakeIssue> = {}): FakeIssue {
    const issues = (this.projects[project] ??= []);
    const issue: FakeIssue = {
      key: `${project}-${issues.length + 1}`,
      summary: `Summary of ${project}-${issues.length + 1}`,
      descriptionHtml: null,
      status: 'To Do',
      labels: [],
      reporter: ADA,
      assignee: null,
      created: '2026-12-01T10:00:00.000+0100',
      updated: '2026-12-01T10:00:00.000+0100',
      comments: [],
      ...overrides,
    };
    issues.push(issue);
    return issue;
  }

  /** Changes an issue the way an edit in Jira does: updated moves to now. */
  edit(issue: FakeIssue, changes: Partial<FakeIssue>): void {
    Object.assign(issue, changes, { updated: new Date().toISOString() });
  }

  requestsTo(path: string): URL[] {
    return this.requests.filter((url) => {
      return url.pathname === `/rest/api/3${path}`;
    });
  }

  async answer(url: URL, headers: Headers): Promise<Response> {
    this.requests.push(url);
    const expected = `Basic ${Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64')}`;
    if (headers.get('Authorization') !== expected) {
      return Response.json(
        { errorMessages: ['Client must be authenticated'] },
        { status: 401 },
      );
    }
    if (this.failNext) {
      const { status, headers: failHeaders } = this.failNext;
      this.failNext = null;
      return Response.json(
        { errorMessages: ['Try again later'] },
        { status, headers: failHeaders },
      );
    }

    const path = url.pathname.replace('/rest/api/3', '');
    const query = url.searchParams;
    if (path === '/project/search') {
      return this.projectSearch(query);
    }
    if (path === '/search/jql') {
      return this.searchJql(query);
    }
    const comment = path.match(/^\/issue\/([^/]+)\/comment$/);
    if (comment) {
      return this.issueComments(comment[1], query);
    }
    return Response.json({ errorMessages: ['Not found'] }, { status: 404 });
  }

  private projectSearch(query: URLSearchParams): Response {
    const wanted = query.get('keys')?.split(',');
    const keys = Object.keys(this.projects).filter((key) => {
      return !wanted || wanted.includes(key);
    });
    const startAt = Number(query.get('startAt') ?? 0);
    const size = Math.min(
      Number(query.get('maxResults') ?? 50),
      this.projectPageCap,
    );
    const values = keys.slice(startAt, startAt + size).map((key) => {
      return { key };
    });
    return Response.json({
      values,
      startAt,
      isLast: startAt + size >= keys.length,
    });
  }

  private searchJql(query: URLSearchParams): Response {
    if (query.has('startAt')) {
      return Response.json(
        { errorMessages: ['startAt is not supported, use nextPageToken'] },
        { status: 400 },
      );
    }
    const jql = query.get('jql') ?? '';
    const project = jql.match(/project = "([^"]+)"/)?.[1];
    const minutes = jql.match(/updated >= -(\d+)m/)?.[1];
    const since = minutes ? Date.now() - Number(minutes) * 60000 : null;
    if (!project || !jql.endsWith('ORDER BY created ASC')) {
      return Response.json({ errorMessages: ['Bad JQL'] }, { status: 400 });
    }

    const matching = (this.projects[project] ?? []).filter((issue) => {
      return since === null || Date.parse(issue.updated) >= since;
    });
    const offset = Number(query.get('nextPageToken') ?? 0);
    const size = Math.min(
      Number(query.get('maxResults') ?? 50),
      this.issuePageCap,
    );
    const fields = (query.get('fields') ?? '').split(',');
    const rendered = (query.get('expand') ?? '').includes('renderedFields');
    const page = matching.slice(offset, offset + size);
    return Response.json({
      issues: page.map((issue) => {
        return this.issueJson(issue, fields, rendered);
      }),
      ...(offset + size < matching.length
        ? { nextPageToken: String(offset + size) }
        : {}),
    });
  }

  private issueJson(issue: FakeIssue, fields: string[], rendered: boolean) {
    const all: Record<string, unknown> = {
      summary: issue.summary,
      description: issue.descriptionHtml === null ? null : adf(issue),
      status: { name: issue.status },
      labels: issue.labels,
      reporter: issue.reporter,
      assignee: issue.assignee,
      created: issue.created,
      updated: issue.updated,
      // In search results the comments themselves are always left out
      comment: {
        comments: [],
        maxResults: 0,
        total: issue.comments.length,
        startAt: 0,
      },
    };
    const picked = Object.fromEntries(
      Object.entries(all).filter(([field]) => {
        return fields.includes(field);
      }),
    );
    return {
      key: issue.key,
      fields: picked,
      ...(rendered
        ? {
            renderedFields: fields.includes('description')
              ? { description: issue.descriptionHtml }
              : {},
          }
        : {}),
    };
  }

  private issueComments(key: string, query: URLSearchParams): Response {
    const issue = Object.values(this.projects)
      .flat()
      .find((candidate) => {
        return candidate.key === key;
      });
    if (!issue) {
      return Response.json(
        { errorMessages: ['Issue does not exist'] },
        { status: 404 },
      );
    }
    const startAt = Number(query.get('startAt') ?? 0);
    const size = Math.min(Number(query.get('maxResults') ?? 50), 100);
    const rendered = query.get('expand') === 'renderedBody';
    return Response.json({
      startAt,
      maxResults: size,
      total: issue.comments.length,
      comments: issue.comments.slice(startAt, startAt + size).map((comment) => {
        return {
          author: comment.author,
          body: { type: 'doc', version: 1, content: [] },
          ...(rendered ? { renderedBody: comment.html } : {}),
        };
      }),
    });
  }
}

/** Atlassian Document Format, what an unrendered description looks like. */
function adf(issue: FakeIssue) {
  return {
    type: 'doc',
    version: 1,
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: issue.summary }] },
    ],
  };
}

describe('JiraIntegration', () => {
  let fake: FakeJira;
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    fake = new FakeJira();
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      return fake.answer(new URL(String(input)), new Headers(init?.headers));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function jira(credentials: Record<string, unknown> = {}) {
    return new JiraIntegration(
      {
        siteUrl: 'acme.atlassian.net/jira/software/projects',
        email: EMAIL,
        apiToken: TOKEN,
        ...credentials,
        __syncState: syncState,
      },
      undefined,
      undefined,
      'user-integration-1',
      undefined,
      async (ids) => {
        return new Map(
          [...saved].filter(([id]) => {
            return ids.includes(id);
          }),
        );
      },
      undefined,
      async (prefix) => {
        return new Set(
          [...saved.keys()].filter((id) => {
            return id.startsWith(prefix);
          }),
        );
      },
    );
  }

  /** Runs a whole sync and saves what it returns, like the poller. */
  async function sync(
    credentials: Record<string, unknown> = {},
  ): Promise<string[]> {
    const outcomes: string[] = [];
    const queue = [new IssueTrackerTask('start')];
    while (queue.length > 0) {
      const result = await jira(credentials).runTask(queue.shift());
      queue.push(...result.tasks);
      syncState = { ...syncState, ...result.syncState };
      result.output.forEach((output) => {
        outcomes.push(`${output.deleted ? 'removed' : 'saved'} ${output.id}`);
        if (output.deleted) {
          saved.delete(output.id);
          return;
        }
        saved.set(output.id, {
          externalId: output.id,
          externalTimestamp: output.timestamp,
          createdAt: null,
          content: { ...output.content },
          searchableText: output.searchableText,
        } as ContentState);
      });
    }
    return outcomes;
  }

  function savedIssue(id: string): {
    content: BaseContent;
    searchableText: string;
  } {
    const state = saved.get(id) as ContentState & { searchableText: string };
    expect(state).toBeDefined();
    return {
      content: state.content as unknown as BaseContent,
      searchableText: state.searchableText,
    };
  }

  describe('signing in', () => {
    it('sends the email and API token to the site, wherever the URL pointed', async () => {
      fake.addIssue('APP');
      await jira({
        siteUrl: 'http://acme.atlassian.net/jira/software/projects/APP',
      }).runTask(new IssueTrackerTask('start'));

      expect(fake.requests[0].origin).toBe('https://acme.atlassian.net');
      expect(fake.requests[0].pathname).toBe('/rest/api/3/project/search');
    });

    it('trims the email and token people paste with spaces', async () => {
      fake.addIssue('APP');
      await expect(
        jira({
          email: ` ${EMAIL} `,
          apiToken: `${TOKEN}\n`,
        }).validateAuthentication(),
      ).resolves.toBe(true);
    });

    it('says the login is wrong, and asks to sign in again, for a bad token', async () => {
      fake.addIssue('APP');
      await expect(
        jira({ apiToken: 'wrong' }).validateAuthentication(),
      ).resolves.toBe(false);

      const error = await jira({ apiToken: 'wrong' })
        .runTask(new IssueTrackerTask('start'))
        .catch((caught) => {
          return caught;
        });
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(401);
    });
  });

  describe('projects', () => {
    it('indexes every project the user can see, past the first page', async () => {
      fake.projectPageCap = 2;
      ['APP', 'OPS', 'WEB'].forEach((key) => {
        fake.addIssue(key);
      });

      await expect(sync()).resolves.toEqual([
        'saved jira:APP#1',
        'saved jira:OPS#1',
        'saved jira:WEB#1',
      ]);
      expect(fake.requestsTo('/project/search')).toHaveLength(2);
    });

    it('indexes only the chosen projects, whatever their case and spacing', async () => {
      ['APP', 'OPS', 'WEB'].forEach((key) => {
        fake.addIssue(key);
      });

      await expect(sync({ projects: ' app , web' })).resolves.toEqual([
        'saved jira:APP#1',
        'saved jira:WEB#1',
      ]);
    });

    it('fails for a project that does not exist', async () => {
      fake.addIssue('APP');
      await expect(
        jira({ projects: 'app, nope' }).runTask(new IssueTrackerTask('start')),
      ).rejects.toThrow("Jira has no project NOPE, or you can't see it");
    });
  });

  describe('what an issue saves', () => {
    it('saves the title, the description and every comment', async () => {
      fake.addIssue('APP', {
        summary: 'Login fails on Safari',
        descriptionHtml:
          '<p>Steps:</p><ol><li>Open <a href="https://acme.test/login">the login page</a></li><li>Press <b>Sign in</b></li></ol><pre><code>TypeError: undefined</code></pre>',
        status: 'In Progress',
        labels: ['backend', 'safari'],
        assignee: BOB,
        comments: [
          { author: BOB, html: '<p>Can reproduce on 17.2</p>' },
          {
            author: { displayName: 'Cy', emailAddress: 'cy@example.com' },
            html: '<p>Fixed in <a href="https://x">1.2</a></p>',
          },
        ],
      });

      await sync();
      const { content, searchableText } = savedIssue('jira:APP#1');

      expect(content.title).toBe('Login fails on Safari');
      expect(content.body).toContain('Steps:');
      expect(content.body).toContain('Open the login page');
      expect(content.body).toContain('Press Sign in');
      expect(content.body).toContain('TypeError: undefined');
      expect(content.body).toContain('Bob: Can reproduce on 17.2');
      expect(content.body).toContain('Cy: Fixed in 1.2');
      expect(content.body.indexOf('Steps:')).toBeLessThan(
        content.body.indexOf('Bob:'),
      );
      expect(content.body).not.toContain('<');
      expect(content.source).toBe('https://acme.atlassian.net/browse/APP-1');
      expect(content.metadata).toMatchObject({
        project: 'APP',
        number: '1',
        reference: 'APP-1',
        state: 'In Progress',
        labels: ['backend', 'safari'],
        commentCount: 2,
      });
      expect(content.identities).toEqual(
        expect.arrayContaining([
          { value: 'ada@example.com', role: 'sender' },
          { value: 'bob', role: 'participant' },
          { value: 'cy@example.com', role: 'participant' },
        ]),
      );
      expect(searchableText).toContain('Login fails on Safari');
      expect(searchableText).toContain('Can reproduce on 17.2');
      expect(searchableText).toContain('APP-1');
      expect(searchableText).toContain('safari');
    });

    it('asks Jira to render the description, since the plain one is a document tree', async () => {
      fake.addIssue('APP', { descriptionHtml: '<p>Hello</p>' });
      await sync();

      const search = fake.requestsTo('/search/jql')[0].searchParams;
      expect(search.get('fields').split(',')).toEqual(
        expect.arrayContaining(['summary', 'description', 'comment']),
      );
      expect(search.get('expand')).toBe('renderedFields');
      expect(savedIssue('jira:APP#1').content.body).toBe('Hello');
    });

    it('saves an issue with no description and no comments, without asking for comments', async () => {
      fake.addIssue('APP', { summary: 'Just a title', reporter: null });
      await sync();

      const { content } = savedIssue('jira:APP#1');
      expect(content.title).toBe('Just a title');
      expect(content.metadata.commentCount).toBe(0);
      expect(fake.requestsTo('/issue/APP-1/comment')).toHaveLength(0);
    });

    it('reads every comment of an issue with more than a page of them', async () => {
      fake.addIssue('APP', {
        comments: Array.from({ length: 230 }, (_, index) => {
          return { author: BOB, html: `<p>Comment number ${index + 1}</p>` };
        }),
      });

      await sync();
      const { content } = savedIssue('jira:APP#1');

      expect(content.metadata.commentCount).toBe(230);
      expect(content.body).toContain('Comment number 1\n');
      expect(content.body).toContain('Comment number 230');
      expect(
        fake.requestsTo('/issue/APP-1/comment').map((url) => {
          return url.searchParams.get('startAt');
        }),
      ).toEqual(['0', '100', '200']);
      expect(
        fake.requestsTo('/issue/APP-1/comment')[0].searchParams.get('expand'),
      ).toBe('renderedBody');
    });
  });

  describe('syncing', () => {
    it('pages through every issue, even when Jira returns fewer than asked', async () => {
      fake.issuePageCap = 2;
      for (let i = 0; i < 5; i++) {
        fake.addIssue('APP');
      }

      await expect(sync()).resolves.toEqual([
        'saved jira:APP#1',
        'saved jira:APP#2',
        'saved jira:APP#3',
        'saved jira:APP#4',
        'saved jira:APP#5',
      ]);
      expect(
        fake.requestsTo('/search/jql').map((url) => {
          return url.searchParams.get('nextPageToken');
        }),
      ).toEqual([null, '2', '4']);
    });

    it('asks for issues updated since the last sync, in minutes', async () => {
      const now = Date.now();
      jest.spyOn(Date, 'now').mockReturnValue(now);
      fake.addIssue('APP');
      const result = await jira().runTask(
        new IssueTrackerTask('listIssues', {
          project: 'APP',
          page: 1,
          startedAt: new Date(now).toISOString(),
          since: new Date(now - 90 * 60 * 1000).toISOString(),
        }),
      );

      // A minute more than it's been, so nothing slips between syncs
      expect(fake.requestsTo('/search/jql')[0].searchParams.get('jql')).toBe(
        'project = "APP" AND updated >= -91m ORDER BY created ASC',
      );
      expect(result.output).toHaveLength(0);
    });

    it('saves a changed description or a new comment on the next sync, and nothing else', async () => {
      const first = fake.addIssue('APP', { descriptionHtml: '<p>Old</p>' });
      const second = fake.addIssue('APP');
      fake.addIssue('APP');
      await sync();

      fake.edit(first, { descriptionHtml: '<p>New text</p>' });
      fake.edit(second, {
        comments: [{ author: BOB, html: '<p>A new comment</p>' }],
      });

      await expect(sync()).resolves.toEqual([
        'saved jira:APP#1',
        'saved jira:APP#2',
      ]);
      expect(savedIssue('jira:APP#1').content.body).toBe('New text');
      expect(savedIssue('jira:APP#2').content.body).toBe('Bob: A new comment');
      await expect(sync()).resolves.toEqual([]);
    });

    it('saves everything again when asked to refetch', async () => {
      fake.addIssue('APP');
      fake.addIssue('APP');
      await sync();

      await expect(sync({ __forceRefetch: true })).resolves.toEqual([
        'saved jira:APP#1',
        'saved jira:APP#2',
      ]);
    });

    it('removes a deleted issue when everything is listed again', async () => {
      fake.addIssue('APP');
      fake.addIssue('APP');
      await sync();
      fake.projects.APP.pop();

      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      syncState['project:APP'] = {
        syncedAt: eightDaysAgo.toISOString(),
        listedAt: eightDaysAgo.toISOString(),
      };

      await expect(sync()).resolves.toEqual(['removed jira:APP#2']);
    });

    it('removes the issues of a project that is no longer chosen', async () => {
      fake.addIssue('APP');
      fake.addIssue('OPS');
      await sync();

      await expect(sync({ projects: 'APP' })).resolves.toEqual([
        'removed jira:OPS#1',
      ]);
    });

    it('lets the poller retry when Jira is rate limiting', async () => {
      fake.addIssue('APP');
      fake.failNext = { status: 429, headers: { 'Retry-After': '30' } };

      const error = await jira()
        .runTask(new IssueTrackerTask('start'))
        .catch((caught) => {
          return caught;
        });
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(429);
      expect(error.response.headers['retry-after']).toBe('30');
    });
  });
});
