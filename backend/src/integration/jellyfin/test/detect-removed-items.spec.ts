// Unit tests for Jellyfin's whole-item removal check (XDOa1gnW): after the
// last listItems page, detectRemovedItems compares every video item still in
// Jellyfin with the items Yew holds subtitles for and deletes the gone ones -
// failing safe when the listing is empty, errors, or would remove too much.
// global.fetch is mocked - no real Jellyfin server.

import {
  JellyfinIntegration,
  JellyfinAuthCredentials,
  JellyfinTask,
  JellyfinTaskPayload,
} from '../src/main';

const credentials = () =>
  new JellyfinAuthCredentials({
    serverUrl: 'https://jellyfin.example.com',
    apiKey: 'test-key',
  });

const makeIntegration = (knownIds: string[]) =>
  new JellyfinIntegration(
    credentials(),
    undefined,
    undefined,
    'user-integration-1',
    undefined,
    async () => new Map(),
    undefined,
    async (prefix: string) =>
      new Set(knownIds.filter((id) => id.startsWith(prefix))),
  );

// Jellyfin /Items returning these item ids (paged by Limit/StartIndex).
const mockLibrary = (itemIds: string[], opts: { status?: number } = {}) =>
  jest.fn(async (url: string) => {
    if (opts.status && opts.status !== 200) {
      return { ok: false, status: opts.status, json: async () => ({}) } as any;
    }
    const params = new URL(url).searchParams;
    const start = Number(params.get('StartIndex') || 0);
    const limit = Number(params.get('Limit') || 1000);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        Items: itemIds.slice(start, start + limit).map((Id) => ({ Id })),
        TotalRecordCount: itemIds.length,
      }),
    } as any;
  });

const detectTask = () =>
  new JellyfinTask('detectRemovedItems', new JellyfinTaskPayload());

// 20 items in Jellyfin, each with one known subtitle in Yew.
const library = Array.from({ length: 20 }, (_, i) => `item${i}`);
const knownFor = (itemIds: string[]) =>
  itemIds.map((id) => `jellyfin:${id}:${id}:2`);

describe('JellyfinIntegration detectRemovedItems', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deletes every subtitle of an item no longer in Jellyfin', async () => {
    global.fetch = mockLibrary(library) as any;
    const integration = makeIntegration([
      ...knownFor(library),
      'jellyfin:gone:gone:2',
      'jellyfin:gone:gone:5',
    ]);

    const result = await integration.runTask(detectTask());

    expect(result.output.every((o) => o.deleted)).toBe(true);
    expect(result.output.map((o) => o.id).sort()).toEqual([
      'jellyfin:gone:gone:2',
      'jellyfin:gone:gone:5',
    ]);
    expect(result.tasks).toEqual([]);
  });

  it('deletes nothing when every known item is still present', async () => {
    global.fetch = mockLibrary(library) as any;
    const result = await makeIntegration(knownFor(library)).runTask(
      detectTask(),
    );
    expect(result.output).toEqual([]);
  });

  it('asks Jellyfin for all video items (not just configured types)', async () => {
    const fetchMock = mockLibrary(library);
    global.fetch = fetchMock as any;
    await makeIntegration(knownFor(library)).runTask(detectTask());

    const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get('MediaTypes')).toBe('Video');
    expect(params.get('IncludeItemTypes')).toBeNull();
  });

  it('pages through a large library', async () => {
    const big = Array.from({ length: 2500 }, (_, i) => `item${i}`);
    const fetchMock = mockLibrary(big);
    global.fetch = fetchMock as any;

    const result = await makeIntegration(knownFor(big)).runTask(detectTask());

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.output).toEqual([]);
  });

  it('fails safe: an empty Jellyfin listing deletes nothing', async () => {
    global.fetch = mockLibrary([]) as any;
    const result = await makeIntegration(knownFor(library)).runTask(
      detectTask(),
    );
    expect(result.output).toEqual([]);
  });

  it('fails safe: a Jellyfin error deletes nothing', async () => {
    global.fetch = mockLibrary(library, { status: 503 }) as any;
    const result = await makeIntegration(knownFor(library)).runTask(
      detectTask(),
    );
    expect(result.output).toEqual([]);
  });

  it('fails safe: removing more than 10% of known items at once deletes nothing', async () => {
    // 20 known items, only 17 still present -> 3/20 = 15% would be removed.
    global.fetch = mockLibrary(library.slice(0, 17)) as any;
    const result = await makeIntegration(knownFor(library)).runTask(
      detectTask(),
    );
    expect(result.output).toEqual([]);
  });

  it('removes up to the 10% limit', async () => {
    // 20 known, 18 present -> 2/20 = 10%, allowed.
    global.fetch = mockLibrary(library.slice(0, 18)) as any;
    const result = await makeIntegration(knownFor(library)).runTask(
      detectTask(),
    );
    expect(result.output.map((o) => o.id).sort()).toEqual(
      knownFor(['item18', 'item19']).sort(),
    );
  });
});

describe('JellyfinIntegration listItems triggers detectRemovedItems', () => {
  const page = (items: any[], total: number) =>
    jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ Items: items, TotalRecordCount: total }),
    })) as any;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('the last page enqueues detectRemovedItems', async () => {
    global.fetch = page([{ Id: 'a', MediaSources: [] }], 1);
    const result = await makeIntegration([]).runTask(
      new JellyfinTask('listItems', new JellyfinTaskPayload({ startIndex: 0 })),
    );
    expect(result.tasks.map((t) => t.type)).toEqual(['detectRemovedItems']);
  });

  it('a middle page enqueues the next page, not the check', async () => {
    global.fetch = page([{ Id: 'a', MediaSources: [] }], 5);
    const result = await makeIntegration([]).runTask(
      new JellyfinTask('listItems', new JellyfinTaskPayload({ startIndex: 0 })),
    );
    expect(result.tasks.map((t) => t.type)).toEqual(['listItems']);
  });

  it('a failed page enqueues neither (the listing is incomplete)', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    })) as any;
    const result = await makeIntegration([]).runTask(
      new JellyfinTask('listItems', new JellyfinTaskPayload({ startIndex: 0 })),
    );
    expect(result.tasks).toEqual([]);
  });
});
