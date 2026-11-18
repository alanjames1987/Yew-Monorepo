// Deterministic unit tests for the Jellyfin integration. global.fetch is
// mocked so no real Jellyfin server is involved. Runs in the backend suite via
// test.spec.ts (the backend's jest only picks up *.spec.ts files) - same split
// used by ftp/test/test.ts + test.spec.ts.

import {
  JellyfinIntegration,
  JellyfinAuthCredentials,
  JellyfinTask,
  JellyfinTaskPayload,
} from '../src/main';
import { ContentState } from '../../_base/main';

const credentials = () =>
  new JellyfinAuthCredentials({
    serverUrl: 'https://jellyfin.example.com/',
    apiKey: 'test-key',
    itemTypes: 'Movie,Episode',
    pageSize: 200,
  });

// Build an integration with optional saved content state (for incremental
// checks) and known external ids (for delete detection).
const makeIntegration = (
  options: {
    states?: Map<string, ContentState>;
    knownIds?: Set<string>;
    forceRefetch?: boolean;
    indexImageSubtitles?: boolean;
  } = {},
) =>
  new JellyfinIntegration(
    // __forceRefetch rides in on the credentials bag exactly as the polling
    // processor injects it for a user-triggered force re-sync.
    Object.assign(
      credentials(),
      {
        __forceRefetch: options.forceRefetch ?? false,
      },
      options.indexImageSubtitles !== undefined
        ? { indexImageSubtitles: options.indexImageSubtitles }
        : {},
    ) as any,
    undefined, // contentExists
    undefined, // credentialService
    'user-integration-1',
    undefined, // logger
    async (ids: string[]) => {
      const map = new Map<string, ContentState>();
      for (const id of ids) {
        const state = options.states?.get(id);
        if (state) {
          map.set(id, state);
        }
      }
      return map;
    },
    undefined, // manifest
    async (prefix: string) =>
      new Set(
        Array.from(options.knownIds || []).filter((id) =>
          id.startsWith(prefix),
        ),
      ),
  );

// A Jellyfin /Items episode with one text (SRT) subtitle and one image (PGS)
// subtitle track. Both are enqueued now - the text track is downloaded as
// SRT, the image track is OCR'd to text (flagged isImage on its payload).
const episodeItem = (overrides: Record<string, any> = {}) => ({
  Id: 'item1',
  Name: 'The One With The Test',
  Type: 'Episode',
  SeriesName: 'Friends',
  ParentIndexNumber: 1,
  IndexNumber: 2,
  Etag: 'etag-v1',
  MediaSources: [
    {
      Id: 'src1',
      MediaStreams: [
        { Type: 'Video', Index: 0, Codec: 'h264' },
        {
          Type: 'Subtitle',
          Index: 2,
          Codec: 'subrip',
          Language: 'eng',
          IsTextSubtitleStream: true,
          IsForced: false,
          IsHearingImpaired: false,
        },
        {
          Type: 'Subtitle',
          Index: 3,
          Codec: 'PGSSUB',
          Language: 'eng',
          IsTextSubtitleStream: false,
        },
      ],
    },
  ],
  ...overrides,
});

const SRT_FIXTURE = [
  '1',
  '00:00:01,000 --> 00:00:04,000',
  '<i>Hello there.</i>',
  '',
  '2',
  '00:00:05,000 --> 00:00:08,000',
  'General Kenobi.',
  '',
].join('\n');

// Mock fetch by routing on the URL. Returns a canned /Items page and a canned
// Stream.srt; everything else 200s empty (e.g. /System/Info).
const mockFetch = (config: {
  items?: any[];
  total?: number;
  subtitle?: string;
  subtitleStatus?: number;
}) => {
  return jest.fn(async (url: string) => {
    if (url.includes('/Items?')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          Items: config.items || [],
          TotalRecordCount: config.total ?? (config.items || []).length,
        }),
      } as any;
    }
    if (url.includes('/Subtitles/')) {
      const status = config.subtitleStatus ?? 200;
      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => config.subtitle ?? SRT_FIXTURE,
      } as any;
    }
    return { ok: true, status: 200, json: async () => ({}) } as any;
  });
};

describe('JellyfinIntegration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('validateAuthentication', () => {
    it('returns true when the server responds OK', async () => {
      global.fetch = mockFetch({}) as any;
      const integration = makeIntegration();
      expect(await integration.validateAuthentication()).toBe(true);
    });

    it('returns false when the server rejects the credentials', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 401,
      })) as any;
      const integration = makeIntegration();
      expect(await integration.validateAuthentication()).toBe(false);
    });
  });

  describe('listItems', () => {
    it('enqueues downloads for both text and image subtitle tracks (image flagged isImage)', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 1 }) as any;
      const integration = makeIntegration();

      const result = await integration.runTask(
        new JellyfinTask('start', new JellyfinTaskPayload({})),
      );

      expect(result.output).toEqual([]);
      const downloads = (result.tasks || []).filter(
        (t) => t.type === 'downloadSubtitle',
      );
      expect(downloads).toHaveLength(2);

      // Text track (subrip) - downloaded as SRT.
      const textDownload = downloads.find((t) => t.payload.streamIndex === 2);
      expect(textDownload?.payload).toEqual(
        expect.objectContaining({
          itemId: 'item1',
          mediaSourceId: 'src1',
          streamIndex: 2,
          language: 'eng',
          seriesName: 'Friends',
          isImage: false,
        }),
      );

      // Image track (PGS) - OCR'd to text, flagged isImage.
      const imageDownload = downloads.find((t) => t.payload.streamIndex === 3);
      expect(imageDownload?.payload).toEqual(
        expect.objectContaining({
          streamIndex: 3,
          language: 'eng',
          isImage: true,
        }),
      );
    });

    it('skips image subtitle tracks when indexImageSubtitles is false (text only)', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 1 }) as any;
      const integration = makeIntegration({ indexImageSubtitles: false });

      const result = await integration.runTask(
        new JellyfinTask('start', new JellyfinTaskPayload({})),
      );

      const downloads = (result.tasks || []).filter(
        (t) => t.type === 'downloadSubtitle',
      );
      // Only the text (subrip) track is enqueued; the image (PGS) track is skipped.
      expect(downloads).toHaveLength(1);
      expect(downloads[0].payload.streamIndex).toBe(2);
      expect(downloads[0].payload.isImage).toBe(false);
      expect(downloads.find((t) => t.payload.isImage)).toBeUndefined();
    });

    it('enqueues a next-page task when more items remain', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 5 }) as any;
      const integration = makeIntegration();

      const result = await integration.runTask(
        new JellyfinTask(
          'listItems',
          new JellyfinTaskPayload({ startIndex: 0 }),
        ),
      );

      const nextPage = (result.tasks || []).filter(
        (t) => t.type === 'listItems',
      );
      expect(nextPage).toHaveLength(1);
      expect(nextPage[0].payload.startIndex).toBe(1);
    });

    it('does not enqueue a next-page task on the last page', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 1 }) as any;
      const integration = makeIntegration();

      const result = await integration.runTask(
        new JellyfinTask(
          'listItems',
          new JellyfinTaskPayload({ startIndex: 0 }),
        ),
      );

      expect(
        (result.tasks || []).filter((t) => t.type === 'listItems'),
      ).toEqual([]);
    });

    it('skips tracks already indexed at the same Etag (incremental)', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 1 }) as any;
      // Both tracks (text index 2 + image index 3) already indexed at the
      // current Etag - an unchanged poll re-downloads neither.
      const states = new Map<string, ContentState>([
        [
          'jellyfin:item1:src1:2',
          {
            externalId: 'jellyfin:item1:src1:2',
            externalTimestamp: null,
            createdAt: null,
            content: { metadata: { itemEtag: 'etag-v1' } },
          },
        ],
        [
          'jellyfin:item1:src1:3',
          {
            externalId: 'jellyfin:item1:src1:3',
            externalTimestamp: null,
            createdAt: null,
            content: { metadata: { itemEtag: 'etag-v1' } },
          },
        ],
      ]);
      const integration = makeIntegration({ states });

      const result = await integration.runTask(
        new JellyfinTask(
          'listItems',
          new JellyfinTaskPayload({ startIndex: 0 }),
        ),
      );

      expect(
        (result.tasks || []).filter((t) => t.type === 'downloadSubtitle'),
      ).toEqual([]);
    });

    it('re-downloads tracks at the same Etag when forceRefetch is set', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 1 }) as any;
      const states = new Map<string, ContentState>([
        [
          'jellyfin:item1:src1:2',
          {
            externalId: 'jellyfin:item1:src1:2',
            externalTimestamp: null,
            createdAt: null,
            content: { metadata: { itemEtag: 'etag-v1' } },
          },
        ],
        [
          'jellyfin:item1:src1:3',
          {
            externalId: 'jellyfin:item1:src1:3',
            externalTimestamp: null,
            createdAt: null,
            content: { metadata: { itemEtag: 'etag-v1' } },
          },
        ],
      ]);
      // Same stored Etag as the live item - a normal poll skips both tracks
      // (see the "skips tracks already indexed at the same Etag" test). A
      // force re-sync must re-download them anyway, which is how backfills of a
      // newer ingest shape (e.g. subtitle cue timestamps) reach old content.
      const integration = makeIntegration({ states, forceRefetch: true });

      const result = await integration.runTask(
        new JellyfinTask(
          'listItems',
          new JellyfinTaskPayload({ startIndex: 0 }),
        ),
      );

      expect(
        (result.tasks || []).filter((t) => t.type === 'downloadSubtitle'),
      ).toHaveLength(2);
    });

    it('re-downloads tracks when the item Etag changed', async () => {
      global.fetch = mockFetch({ items: [episodeItem()], total: 1 }) as any;
      const states = new Map<string, ContentState>([
        [
          'jellyfin:item1:src1:2',
          {
            externalId: 'jellyfin:item1:src1:2',
            externalTimestamp: null,
            createdAt: null,
            content: { metadata: { itemEtag: 'etag-OLD' } },
          },
        ],
        [
          'jellyfin:item1:src1:3',
          {
            externalId: 'jellyfin:item1:src1:3',
            externalTimestamp: null,
            createdAt: null,
            content: { metadata: { itemEtag: 'etag-OLD' } },
          },
        ],
      ]);
      const integration = makeIntegration({ states });

      const result = await integration.runTask(
        new JellyfinTask(
          'listItems',
          new JellyfinTaskPayload({ startIndex: 0 }),
        ),
      );

      expect(
        (result.tasks || []).filter((t) => t.type === 'downloadSubtitle'),
      ).toHaveLength(2);
    });
  });

  describe('downloadSubtitle', () => {
    const downloadTask = () =>
      new JellyfinTask(
        'downloadSubtitle',
        new JellyfinTaskPayload({
          itemId: 'item1',
          mediaSourceId: 'src1',
          streamIndex: 2,
          itemName: 'The One With The Test',
          itemType: 'Episode',
          seriesName: 'Friends',
          seasonNumber: 1,
          episodeNumber: 2,
          language: 'eng',
          codec: 'subrip',
          itemEtag: 'etag-v1',
        }),
      );

    it('emits cleaned dialogue in the body and timestamped cues in metadata', async () => {
      global.fetch = mockFetch({ subtitle: SRT_FIXTURE }) as any;
      const integration = makeIntegration();

      const result = await integration.runTask(downloadTask());

      expect(result.tasks).toEqual([]);
      expect(result.output).toHaveLength(1);
      const output = result.output[0];
      expect(output.code).toBe(200);
      expect(output.id).toBe('jellyfin:item1:src1:2');
      // Cue numbers, timestamps and <i> tags are stripped.
      expect(output.content.body).toBe('Hello there.\nGeneral Kenobi.');
      expect(output.content.title).toBe(
        'Friends - S01E02 - The One With The Test [eng]',
      );
      expect(output.content.source).toBe(
        'https://jellyfin.example.com/web/#/details?id=item1',
      );
      expect(output.content.identities).toEqual([]);
      expect(output.content.metadata).toEqual(
        expect.objectContaining({
          itemId: 'item1',
          streamIndex: 2,
          language: 'eng',
          itemEtag: 'etag-v1',
        }),
      );
      // Series name is folded into searchableText even though it lives in title.
      expect(output.searchableText).toContain('Friends');
      expect(output.searchableText).toContain('General Kenobi');
      // Timestamps are preserved as structured cues in metadata (NOT the body),
      // so timing queries can be answered without polluting the embeddings.
      expect(output.content.metadata.cues).toEqual([
        { start: '00:00:01,000', end: '00:00:04,000', text: 'Hello there.' },
        { start: '00:00:05,000', end: '00:00:08,000', text: 'General Kenobi.' },
      ]);
      // The timestamped cues must NOT leak into the embedded/searchable text.
      expect(output.content.body).not.toContain('-->');
      expect(output.searchableText).not.toContain('00:00:01');
    });

    it('produces no output for a permanent extraction failure', async () => {
      global.fetch = mockFetch({ subtitleStatus: 404 }) as any;
      const integration = makeIntegration();

      const result = await integration.runTask(downloadTask());

      expect(result.output).toEqual([]);
    });

    it('rethrows on a transient extraction failure so polling can retry', async () => {
      global.fetch = mockFetch({ subtitleStatus: 503 }) as any;
      const integration = makeIntegration();

      await expect(integration.runTask(downloadTask())).rejects.toThrow();
    });
  });
});
