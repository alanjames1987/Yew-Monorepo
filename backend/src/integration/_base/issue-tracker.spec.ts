import { ContentState } from './main';
import {
  IssuePage,
  IssueTrackerIntegration,
  IssueTrackerTask,
  TrackerComment,
  TrackerIssue,
} from './issue-tracker';
import { ApiError, toApiError } from './http';

/** Issues per project, in pages of two. */
class FakeTracker extends IssueTrackerIntegration {
  static projects: Record<string, TrackerIssue[]>;
  static commentReads: string[];
  static listed: string[]; // project@page of every listing
  static failOnce: string | null; // project@page that fails the first time
  static named: string[] | null; // Projects the user chose, if any
  static errors: Record<string, number>; // Status a named project answers

  protected async listProjects(skipMissing = false): Promise<string[]> {
    if (!FakeTracker.named) {
      return Object.keys(FakeTracker.projects);
    }
    return this.namedProjects(
      FakeTracker.named,
      skipMissing,
      async (project) => {
        const status = FakeTracker.errors[project];
        if (status) {
          throw new ApiError('Fake', status, {}, 'Not Found', status >= 500);
        }
        return project;
      },
    );
  }

  protected async listIssues(
    project: string,
    page: number,
    since?: string,
  ): Promise<IssuePage> {
    const call = `${project}@${page}`;
    FakeTracker.listed.push(call);
    if (FakeTracker.failOnce === call) {
      FakeTracker.failOnce = null;
      throw Object.assign(new Error('rate limited'), { retryable: true });
    }
    const issues = FakeTracker.projects[project].filter((issue) => {
      return !since || issue.updatedAt > since;
    });
    return {
      issues: issues.slice((page - 1) * 2, page * 2),
      hasMore: issues.length > page * 2,
    };
  }

  protected async listComments(
    project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    FakeTracker.commentReads.push(`${project}#${issue.number}`);
    return [{ body: 'a comment' }];
  }
}

function issue(
  number: number,
  overrides: Partial<TrackerIssue> = {},
): TrackerIssue {
  return {
    number,
    title: `Issue ${number}`,
    body: 'body',
    url: `https://example.com/${number}`,
    state: 'open',
    labels: [],
    assignees: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    hasComments: false,
    ...overrides,
  };
}

describe('IssueTrackerIntegration', () => {
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    saved = new Map();
    syncState = {};
    FakeTracker.commentReads = [];
    FakeTracker.listed = [];
    FakeTracker.failOnce = null;
    FakeTracker.named = null;
    FakeTracker.errors = {};
    FakeTracker.projects = {
      'a/app': [issue(1, { hasComments: true }), issue(2), issue(3)],
      'a/site': [issue(1)],
    };
  });

  /** Runs a whole sync and saves what it returns, like the poller. */
  async function sync(
    credentials: Record<string, unknown> = {},
  ): Promise<string[]> {
    const outcomes: string[] = [];
    const queue = [new IssueTrackerTask('start')];
    while (queue.length > 0) {
      const tracker = new FakeTracker(
        { ...credentials, __syncState: syncState },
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
        { domain: 'fake' },
        async (prefix) => {
          return new Set(
            [...saved.keys()].filter((id) => {
              return id.startsWith(prefix);
            }),
          );
        },
      );
      const task = queue.shift();
      const result = await tracker.runTask(task).catch((error) => {
        // The poller retries the same task
        if (error.retryable) {
          queue.unshift(task);
          return { tasks: [], output: [], syncState: {} };
        }
        throw error;
      });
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
        });
      });
    }
    return outcomes;
  }

  it('indexes every issue, and reads comments only where there are any', async () => {
    const outcomes = await sync();

    expect(outcomes.sort()).toEqual([
      'saved fake:a/app#1',
      'saved fake:a/app#2',
      'saved fake:a/app#3',
      'saved fake:a/site#1',
    ]);
    expect(FakeTracker.commentReads).toEqual(['a/app#1']);
    expect(saved.get('fake:a/app#1').content.body).toBe('body\n\na comment');
  });

  it('reads only what changed on the next sync', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    const updatedAt = new Date().toISOString();
    FakeTracker.projects['a/app'][1] = issue(2, { updatedAt });

    await expect(sync()).resolves.toEqual(['saved fake:a/app#2']);
    await expect(sync({ __forceRefetch: true })).resolves.toHaveLength(4);
  });

  it('removes deleted issues when everything is listed again', async () => {
    await sync();
    FakeTracker.projects['a/app'].pop();
    await expect(sync()).resolves.toEqual([]);

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    syncState['project:a/app'] = {
      syncedAt: eightDaysAgo.toISOString(),
      listedAt: eightDaysAgo.toISOString(),
    };

    await expect(sync()).resolves.toEqual(['removed fake:a/app#3']);
  });

  it('removes issues while listing everything, one page a task', async () => {
    FakeTracker.projects['a/app'].push(issue(4));
    await sync();
    FakeTracker.projects['a/app'].shift();
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    syncState['project:a/app'] = {
      syncedAt: eightDaysAgo.toISOString(),
      listedAt: eightDaysAgo.toISOString(),
    };
    FakeTracker.listed = [];
    FakeTracker.failOnce = 'a/app@2';

    await expect(sync()).resolves.toEqual(['removed fake:a/app#1']);
    // Each page once, and once more for the page that failed
    expect(
      FakeTracker.listed.filter((call) => {
        return call.startsWith('a/app');
      }),
    ).toEqual(['a/app@1', 'a/app@2', 'a/app@2']);
  });

  it('removes the issues of a project that is no longer listed', async () => {
    await sync();
    delete FakeTracker.projects['a/site'];

    await expect(sync()).resolves.toEqual(['removed fake:a/site#1']);
    expect(syncState['project:a/site']).toBeNull();
  });

  it('removes the issues of a chosen project that was deleted, and syncs the rest', async () => {
    FakeTracker.named = ['a/app', 'a/site'];
    await sync();
    FakeTracker.errors = { 'a/site': 404 };
    FakeTracker.projects['a/app'].push(
      issue(4, { updatedAt: new Date().toISOString() }),
    );

    await expect(sync()).resolves.toEqual([
      'removed fake:a/site#1',
      'saved fake:a/app#4',
    ]);
    expect(syncState['project:a/site']).toBeNull();
  });

  it('fails when a chosen project answers anything but 404', async () => {
    FakeTracker.named = ['a/app', 'a/site'];
    FakeTracker.errors = { 'a/site': 403 };

    await expect(sync()).rejects.toThrow('answered 403');
  });

  it('makes who opened an issue and its assignees searchable', () => {
    const tracker = new FakeTracker(
      {},
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { domain: 'fake' },
    );
    const content = tracker.toContent({
      project: 'a/app',
      issue: issue(7, {
        author: { name: 'Priya Test', email: 'priya@example.com' },
        assignees: [
          { name: 'Ada L', username: 'ada' },
          { username: 'priya-t', name: 'Priya Test' },
        ],
      }),
      comments: [{ body: 'Done', author: { name: 'Bob' } }],
    });

    expect(content.metadata.people).toEqual([
      'Priya Test',
      'Ada L',
      'ada',
      'priya-t',
    ]);
    const text = tracker.toSearchableText(content);
    expect(text).toContain('Priya Test');
    expect(text).toContain('Ada L ada');
    expect(text).toContain('Bob: Done');
  });
});

describe('toApiError', () => {
  it('waits for a used-up rate limit to reset', async () => {
    const resetAt = Math.floor(Date.now() / 1000) + 600;
    const error = await toApiError(
      'GitHub',
      Response.json(
        { message: 'API rate limit exceeded' },
        {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(resetAt),
          },
        },
      ),
    );

    expect(error.retryable).toBe(true);
    const wait = Number(error.response.headers['retry-after']);
    expect(wait).toBeGreaterThan(590);
    expect(wait).toBeLessThanOrEqual(600);
  });

  it("doesn't retry a request that isn't allowed", async () => {
    const error = await toApiError(
      'GitHub',
      Response.json({ message: 'Forbidden' }, { status: 403 }),
    );

    expect(error.retryable).toBe(false);
  });
});
