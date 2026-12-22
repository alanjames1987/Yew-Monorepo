import { NextcloudNotesIntegration, NextcloudNotesTask } from '../src/main';
import { ContentState } from '../../_base/main';

// Answers shaped like the Notes app's API v1. A real server is tried in the
// README's steps.

describe('NextcloudNotesIntegration', () => {
  let notes: Record<number, Record<string, unknown>>;
  let saved: Map<string, ContentState>;
  let notesApp: boolean;

  beforeEach(() => {
    notes = {
      1: {
        id: 1,
        etag: 'e1',
        title: 'Groceries',
        category: '',
        modified: 1766000000,
        favorite: false,
        content: 'Groceries\n\nMilk',
      },
      2: {
        id: 2,
        etag: 'e2',
        title: 'Wifi',
        category: 'Home',
        modified: 1766000100,
        favorite: true,
        content: 'Wifi\n\nRouter in the hall',
      },
    };
    saved = new Map();
    notesApp = true;
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      const headers = new Headers(init.headers);
      expect(headers.get('Authorization')).toBe(
        `Basic ${Buffer.from('ada:app-pass').toString('base64')}`,
      );
      expect(headers.get('OCS-APIRequest')).toBe('true');
      if (!notesApp) {
        return new Response('Not found', { status: 404 });
      }
      const path = url.pathname.replace('/index.php/apps/notes/api/v1', '');
      if (path === '/notes') {
        expect(url.searchParams.get('exclude')).toBe('content');
        return Response.json(
          Object.values(notes).map(({ content, ...rest }) => {
            return rest;
          }),
        );
      }
      const id = Number(path.split('/')[2]);
      return id in notes
        ? Response.json(notes[id])
        : Response.json({}, { status: 404 });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const notesFor = () => {
    return new NextcloudNotesIntegration(
      {
        serverUrl: 'https://cloud.example.com/',
        username: 'ada',
        appPassword: 'app-pass',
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
  };

  async function sync() {
    const outcomes: string[] = [];
    const queue = [new NextcloudNotesTask('start')];
    while (queue.length > 0) {
      const result = await notesFor().runTask(queue.shift());
      queue.push(...result.tasks);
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

  it('indexes notes, then only changed ones, and removes deleted ones', async () => {
    await expect(sync()).resolves.toEqual([
      'saved nextcloud-notes:1',
      'saved nextcloud-notes:2',
    ]);
    expect(saved.get('nextcloud-notes:2').content).toMatchObject({
      title: 'Wifi',
      body: 'Wifi\n\nRouter in the hall',
      source: 'https://cloud.example.com/index.php/apps/notes/note/2',
    });
    await expect(sync()).resolves.toEqual([]);

    notes[1] = { ...notes[1], etag: 'e1b', content: 'Groceries\n\nMilk, eggs' };
    delete notes[2];

    await expect(sync()).resolves.toEqual([
      'removed nextcloud-notes:2',
      'saved nextcloud-notes:1',
    ]);
    expect(saved.get('nextcloud-notes:1').content.body).toBe(
      'Groceries\n\nMilk, eggs',
    );
  });

  it('removes a note deleted between listing and reading', async () => {
    const result = await notesFor().runTask(
      new NextcloudNotesTask('readNotes', { ids: [9] }),
    );

    expect(result.output).toMatchObject([
      { id: 'nextcloud-notes:9', deleted: true },
    ]);
  });

  it('says when the Notes app is missing', async () => {
    notesApp = false;

    await expect(
      notesFor().runTask(new NextcloudNotesTask('start')),
    ).rejects.toThrow("the Notes app isn't installed");
    await expect(notesFor().validateAuthentication()).resolves.toBe(false);
  });
});
