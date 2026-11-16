// Unit tests for Jellyfin's per-item delete detection: during listItems, a
// subtitle id previously saved under an item that is still present but whose
// track is no longer among its text streams is emitted as deleted. global.fetch
// is mocked - no real Jellyfin server. Runs via delete-detection.spec.ts.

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

const makeIntegration = (knownIds: Set<string>) =>
  new JellyfinIntegration(
    credentials(),
    undefined,
    undefined,
    'user-integration-1',
    undefined,
    async () => new Map(),
    undefined,
    async (prefix: string) =>
      new Set(Array.from(knownIds).filter((id) => id.startsWith(prefix))),
  );

// One item with a single text subtitle track (stream index 2 under src1).
const itemWithOneTextTrack = () => ({
  Id: 'item1',
  Name: 'Movie',
  Type: 'Movie',
  Etag: 'etag-v1',
  MediaSources: [
    {
      Id: 'src1',
      MediaStreams: [
        {
          Type: 'Subtitle',
          Index: 2,
          Codec: 'subrip',
          Language: 'eng',
          IsTextSubtitleStream: true,
        },
      ],
    },
  ],
});

const mockItemsFetch = (items: any[]) =>
  jest.fn(async (url: string) => {
    if (url.includes('/Items?')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ Items: items, TotalRecordCount: items.length }),
      } as any;
    }
    return { ok: true, status: 200, json: async () => ({}) } as any;
  });

const listTask = () =>
  new JellyfinTask('listItems', new JellyfinTaskPayload({ startIndex: 0 }));

describe('JellyfinIntegration delete detection', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('emits a delete for a previously-known track no longer on the item', async () => {
    global.fetch = mockItemsFetch([itemWithOneTextTrack()]) as any;
    // item1 previously had an extra Spanish track at index 3 that is now gone.
    const integration = makeIntegration(
      new Set(['jellyfin:item1:src1:2', 'jellyfin:item1:src1:3']),
    );

    const result = await integration.runTask(listTask());

    const deletes = result.output.filter((o) => o.deleted);
    expect(deletes.map((o) => o.id)).toEqual(['jellyfin:item1:src1:3']);
    expect(deletes[0].content).toEqual({
      title: '',
      body: '',
      source: '',
      metadata: {},
      identities: [],
    });
  });

  it('does not emit a delete for a track that is still present', async () => {
    global.fetch = mockItemsFetch([itemWithOneTextTrack()]) as any;
    const integration = makeIntegration(new Set(['jellyfin:item1:src1:2']));

    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });

  it('emits no delete outputs when nothing was previously known', async () => {
    global.fetch = mockItemsFetch([itemWithOneTextTrack()]) as any;
    const integration = makeIntegration(new Set());

    const result = await integration.runTask(listTask());

    expect(result.output.filter((o) => o.deleted)).toEqual([]);
  });
});
