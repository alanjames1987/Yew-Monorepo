import { ImmichIntegration, ImmichTask } from '../src/main';
import { ContentState } from '../../_base/main';

// Answers shaped like Immich's API reference. A real server is tried in the
// README's steps.

const asset = (id: string, description: string | null, fields: object = {}) => {
  return {
    id,
    type: 'IMAGE',
    originalFileName: `${id}.jpg`,
    fileCreatedAt: '2026-07-01T10:00:00.000Z',
    localDateTime: '2026-07-01T12:00:00.000Z',
    isTrashed: false,
    exifInfo: { description, city: 'Lisbon', state: null, country: 'Portugal' },
    people: [{ name: 'Ada' }, { name: '' }],
    ...fields,
  };
};

describe('ImmichIntegration', () => {
  let library: ReturnType<typeof asset>[];
  let saved: Map<string, ContentState>;
  let bodies: Record<string, unknown>[];

  beforeEach(() => {
    library = [
      asset('a1', 'Sunset at the castle\nwith the whole family'),
      asset('a2', null),
      asset('a3', 'Tram 28'),
    ];
    saved = new Map();
    bodies = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      expect(new Headers(init.headers).get('x-api-key')).toBe('key');
      // Two a page, so paging is tried
      const start = (body.page - 1) * 2;
      return Response.json({
        albums: { items: [] },
        assets: {
          items: library.slice(start, start + 2),
          nextPage: start + 2 < library.length ? String(body.page + 1) : null,
        },
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync() {
    const outcomes: string[] = [];
    const queue = [new ImmichTask('start')];
    while (queue.length > 0) {
      const result = await new ImmichIntegration(
        { serverUrl: 'photos.example.com/', apiKey: 'key' },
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
      ).runTask(queue.shift());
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

  it('indexes only captioned photos, with place and people', async () => {
    await expect(sync()).resolves.toEqual([
      'saved immich:a1',
      'saved immich:a3',
    ]);

    expect(bodies[0]).toMatchObject({
      page: 1,
      withExif: true,
      withPeople: true,
    });
    expect(saved.get('immich:a1').content).toMatchObject({
      title: 'Sunset at the castle',
      body: 'Sunset at the castle\nwith the whole family\n\nTaken in Lisbon, Portugal\n\nWith Ada',
      source: 'http://photos.example.com/photos/a1',
    });
  });

  it('saves edited captions, and removes cleared, trashed and deleted ones', async () => {
    await sync();
    await expect(sync()).resolves.toEqual([]);

    library[0].exifInfo.description = 'Sunset at the castle';
    library[1].exifInfo.description = 'Now captioned';
    library[2] = asset('a3', 'Tram 28', { isTrashed: true });

    await expect(sync()).resolves.toEqual([
      'saved immich:a1',
      'saved immich:a2',
      'removed immich:a3',
    ]);
    library[1].exifInfo.description = ' ';
    library.splice(2, 1);
    await expect(sync()).resolves.toEqual(['removed immich:a2']);
  });
});
