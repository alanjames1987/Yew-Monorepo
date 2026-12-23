import { AsanaIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// Answers shaped like Asana's API reference. Syncing itself is tested in
// _base/issue-tracker.spec.ts.

describe('AsanaIntegration', () => {
  let requests: URL[];

  beforeEach(() => {
    requests = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      requests.push(url);
      const path = url.pathname.replace('/api/1.0', '');
      const answers: Record<string, unknown> = {
        '/workspaces': { data: [{ gid: 'w1' }], next_page: null },
        '/projects': {
          data: [
            { gid: 'p1', name: 'Website' },
            { gid: 'p2', name: 'Launch plan' },
          ],
          next_page: null,
        },
        '/projects/p1': { data: { gid: 'p1', name: 'Website' } },
        '/tasks': url.searchParams.get('offset')
          ? { data: [], next_page: null }
          : {
              data: [
                {
                  gid: 't1',
                  name: 'Fix the login page',
                  notes: 'Safari only',
                  completed: false,
                  permalink_url: 'https://app.asana.com/0/p1/t1',
                  created_at: '2026-12-01T00:00:00.000Z',
                  modified_at: '2026-12-20T00:00:00.000Z',
                  created_by: { name: 'Ada L' },
                  assignee: { name: 'Bob', email: 'bob@example.com' },
                  tags: [{ name: 'bug' }],
                },
              ],
              next_page: { offset: 'eyJ0' },
            },
        '/tasks/t1/stories': {
          data: [
            {
              type: 'system',
              text: 'Ada L created this task',
              created_by: { name: 'Ada L' },
            },
            {
              type: 'comment',
              text: 'Fixed in 1.2',
              created_by: { name: 'Bob' },
            },
          ],
          next_page: null,
        },
      };
      return path in answers
        ? Response.json(answers[path])
        : Response.json(
            { errors: [{ message: 'Not found' }] },
            { status: 404 },
          );
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lists projects by name, and fails for one that does not exist', async () => {
    const asana = (projects: string) => {
      return new AsanaIntegration({ apiToken: 'secret', projects });
    };

    const result = await asana(' website ').runTask(
      new IssueTrackerTask('start'),
    );

    expect(
      result.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['p1']);
    await expect(
      asana('Nope').runTask(new IssueTrackerTask('start')),
    ).rejects.toThrow("Asana has no project nope, or you can't see it");
  });

  it('indexes tasks with their comments, not their events', async () => {
    const result = await new AsanaIntegration({ apiToken: 'secret' }).runTask(
      new IssueTrackerTask('listIssues', {
        project: 'p1',
        page: 1,
        startedAt: '2026-12-21T00:00:00.000Z',
        since: '2026-12-20T00:00:00.000Z',
      }),
    );

    expect(requests[1].searchParams.get('modified_since')).toBe(
      '2026-12-20T00:00:00.000Z',
    );
    expect(result.output[0]).toMatchObject({
      id: 'asana:p1#t1',
      searchableText:
        'Fix the login page Safari only\n\nBob: Fixed in 1.2 Website bug Ada L Bob',
      content: {
        source: 'https://app.asana.com/0/p1/t1',
        metadata: { state: 'open' },
      },
    });
    expect(result.tasks[0].payload).toMatchObject({
      page: 2,
      pageToken: 'eyJ0',
    });
  });
});
