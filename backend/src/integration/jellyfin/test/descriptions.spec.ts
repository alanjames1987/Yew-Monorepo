// Unit tests for Jellyfin descriptions: each subtitle record starts with its
// item's description (overview, cast, genres...), an item with no subtitles
// gets a description-only record, and a description change rebuilds a
// subtitle record from what's stored instead of downloading it again.
// global.fetch is mocked - no real Jellyfin server.

import {
  JellyfinIntegration,
  JellyfinAuthCredentials,
  JellyfinTask,
  JellyfinTaskPayload,
} from '../src/main';
import { ContentState } from '../../_base/main';

const makeIntegration = (
  options: {
    states?: Map<string, ContentState>;
    knownIds?: string[];
    indexDescriptions?: boolean;
    itemTypes?: string;
  } = {},
) =>
  new JellyfinIntegration(
    Object.assign(
      new JellyfinAuthCredentials({
        serverUrl: 'https://jellyfin.example.com',
        apiKey: 'test-key',
        ...(options.itemTypes ? { itemTypes: options.itemTypes } : {}),
      }),
      options.indexDescriptions !== undefined
        ? { indexDescriptions: options.indexDescriptions }
        : {},
    ) as any,
    undefined,
    undefined,
    'user-integration-1',
    undefined,
    async (ids: string[]) =>
      new Map(
        ids
          .filter((id) => options.states?.has(id))
          .map((id) => [id, options.states!.get(id)!]),
      ),
    undefined,
    async (prefix: string) =>
      new Set((options.knownIds ?? []).filter((id) => id.startsWith(prefix))),
  );

// QI's "Albania": a guest star only the description names, and one subtitle.
const episode = (overrides: Record<string, any> = {}) => ({
  Id: 'ep1',
  Name: 'Albania',
  Type: 'Episode',
  IsFolder: false,
  SeriesName: 'QI',
  ParentIndexNumber: 1,
  IndexNumber: 8,
  Etag: 'etag-v1',
  ProductionYear: 2003,
  PremiereDate: '2003-10-30T05:00:00.0000000Z',
  RunTimeTicks: 17_438_000_000,
  CommunityRating: 7.2,
  OfficialRating: 'TV-PG',
  Overview:
    'Stephen Fry and Alan Davies are joined by Linda Smith, Clive Anderson and Sean Lock.',
  Taglines: [],
  Genres: ['Comedy', 'Game-Show'],
  Studios: [{ Name: 'BBC' }],
  Tags: [],
  People: [
    { Name: 'Stephen Fry', Role: 'Self - Presenter', Type: 'Actor' },
    { Name: 'Sean Lock', Role: 'Self', Type: 'GuestStar' },
    { Name: 'Ian Lorimer', Role: 'Director', Type: 'Director' },
    { Name: 'Stephen Fry', Role: 'Self', Type: 'Actor' },
    { Name: 'John Lloyd', Type: 'Producer' },
  ],
  UserData: { Played: true, IsFavorite: true },
  MediaSources: [
    {
      Id: 'src1',
      MediaStreams: [
        { Type: 'Video', Index: 0, Height: 1080 },
        { Type: 'Audio', Index: 1, Language: 'eng' },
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
  ...overrides,
});

const noSubtitles = (overrides: Record<string, any> = {}) =>
  episode({
    Id: 'ep2',
    MediaSources: [{ Id: 'src2', MediaStreams: [{ Type: 'Video', Index: 0 }] }],
    ...overrides,
  });

const SRT = '1\n00:00:01,000 --> 00:00:04,000\nTrees can walk.\n';

const mockFetch = (items: any[]) =>
  jest.fn(async (url: string) => {
    if (url.includes('/Items?')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ Items: items, TotalRecordCount: items.length }),
      } as any;
    }
    if (url.includes('/Subtitles/')) {
      return { ok: true, status: 200, text: async () => SRT } as any;
    }
    return { ok: true, status: 200, json: async () => ({}) } as any;
  });

const listItems = (integration: JellyfinIntegration) =>
  integration.runTask(
    new JellyfinTask('listItems', new JellyfinTaskPayload({ startIndex: 0 })),
  );

const tasksOf = (result: { tasks?: JellyfinTask[] }, type: string) =>
  (result.tasks ?? []).filter((task) => task.type === type);

const stateWith = (id: string, content: Record<string, any>): ContentState => ({
  externalId: id,
  externalTimestamp: null,
  createdAt: null,
  content,
});

describe('JellyfinIntegration descriptions', () => {
  it('asks Jellyfin for descriptions and cast, and scans series and seasons by default', async () => {
    const fetchMock = mockFetch([]);
    global.fetch = fetchMock as any;

    await listItems(makeIntegration());

    const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get('IncludeItemTypes')).toBe('Movie,Episode,Series,Season');
    expect(params.get('Fields')?.split(',')).toEqual(
      expect.arrayContaining([
        'MediaSources',
        'Etag',
        'Overview',
        'People',
        'Genres',
      ]),
    );
  });

  it("gives a subtitle download its item's description and details", async () => {
    global.fetch = mockFetch([episode()]) as any;

    const result = await listItems(makeIntegration());

    const [download] = tasksOf(result, 'downloadSubtitle');
    expect(download.payload.info).toBe(
      [
        'QI - S01E08 - Albania (2003)',
        'Stephen Fry and Alan Davies are joined by Linda Smith, Clive Anderson and Sean Lock.',
        'Genres: Comedy, Game-Show',
        'Cast: Stephen Fry (Self - Presenter)',
        'Guest stars: Sean Lock (Self)',
        'Directed by: Ian Lorimer',
        'Studios: BBC',
      ].join('\n'),
    );
    expect(download.payload.details).toEqual({
      runtimeMinutes: 29,
      officialRating: 'TV-PG',
      communityRating: 7.2,
      premiereDate: '2003-10-30T05:00:00.0000000Z',
      productionYear: 2003,
      resolution: '1080p',
      audioLanguages: ['eng'],
    });
    // Nothing about what this user watched or favourited
    expect(JSON.stringify(download.payload)).not.toMatch(/Played|Favorite/);
    // An item with subtitles gets no description-only record
    expect(result.output).toEqual([]);
  });

  it('puts the description before the dialogue, keeping cues as they were', async () => {
    global.fetch = mockFetch([episode()]) as any;
    const integration = makeIntegration();
    const [download] = tasksOf(
      await listItems(integration),
      'downloadSubtitle',
    );

    const result = await integration.runTask(download);

    const { content, searchableText } = result.output[0];
    const info = download.payload.info as string;
    expect(content.body).toBe(`${info}\n\nTrees can walk.`);
    expect(content.metadata.infoChars).toBe(info.length + 2);
    expect(content.metadata.infoHash).toBe(download.payload.infoHash);
    expect(content.metadata.resolution).toBe('1080p');
    expect(content.metadata.cues).toEqual([
      { start: '00:00:01,000', end: '00:00:04,000', text: 'Trees can walk.' },
    ]);
    // Both who's in it and what's said are searchable in the one record
    expect(searchableText).toContain('Sean Lock');
    expect(searchableText).toContain('Trees can walk.');
  });

  it('saves a description-only record for an episode with no subtitles', async () => {
    global.fetch = mockFetch([noSubtitles()]) as any;

    const result = await listItems(makeIntegration());

    expect(tasksOf(result, 'downloadSubtitle')).toEqual([]);
    expect(result.output).toHaveLength(1);
    const [record] = result.output;
    expect(record.id).toBe('jellyfin:ep2:info');
    expect(record.content.title).toBe('QI - S01E08 - Albania');
    expect(record.content.body).toContain('Guest stars: Sean Lock (Self)');
    expect(record.content.metadata).toEqual(
      expect.objectContaining({
        itemId: 'ep2',
        itemType: 'Episode',
        seriesName: 'QI',
        seasonNumber: 1,
        episodeNumber: 8,
        runtimeMinutes: 29,
      }),
    );
    expect(record.searchableText).toContain('Sean Lock');
  });

  it('saves a record for a series, and for a season only when it has its own overview', async () => {
    global.fetch = mockFetch([
      {
        Id: 'series1',
        Name: 'Arrow',
        Type: 'Series',
        IsFolder: true,
        Overview: 'A billionaire playboy becomes a vigilante.',
      },
      {
        Id: 'season1',
        Name: 'Season 1',
        Type: 'Season',
        IsFolder: true,
        SeriesName: 'Arrow',
        IndexNumber: 1,
        Overview: 'Oliver Queen returns to Starling City.',
      },
      {
        Id: 'season2',
        Name: 'Season 2',
        Type: 'Season',
        IsFolder: true,
        SeriesName: 'Arrow',
        IndexNumber: 2,
      },
    ]) as any;

    const result = await listItems(makeIntegration());

    expect(result.output.map((output) => output.id)).toEqual([
      'jellyfin:series1:info',
      'jellyfin:season1:info',
    ]);
    const season = result.output[1];
    expect(season.content.title).toBe('Arrow - Season 1');
    expect(season.content.metadata).toEqual(
      expect.objectContaining({ seasonNumber: 1, episodeNumber: null }),
    );
  });

  it('leaves an unchanged description-only record alone', async () => {
    global.fetch = mockFetch([noSubtitles()]) as any;
    const first = await listItems(makeIntegration());
    const saved = first.output[0];
    const states = new Map([
      [saved.id, stateWith(saved.id, saved.content as any)],
    ]);

    const result = await listItems(
      makeIntegration({ states, knownIds: [saved.id] }),
    );

    expect(result.output).toEqual([]);
  });

  it('rebuilds a subtitle record from what is stored when only its description changed', async () => {
    const id = 'jellyfin:ep1:src1:2';
    const states = new Map([
      [
        id,
        stateWith(id, {
          body: 'Old description\n\nTrees can walk.',
          metadata: {
            itemEtag: 'etag-v1',
            infoHash: 'old-hash',
            infoChars: 'Old description\n\n'.length,
            cues: [
              {
                start: '00:00:01,000',
                end: '00:00:04,000',
                text: 'Trees can walk.',
              },
            ],
          },
        }),
      ],
    ]);
    const fetchMock = mockFetch([episode()]);
    global.fetch = fetchMock as any;
    const integration = makeIntegration({ states, knownIds: [id] });

    const listed = await listItems(integration);

    expect(tasksOf(listed, 'downloadSubtitle')).toEqual([]);
    const [describe] = tasksOf(listed, 'describeSubtitle');
    expect(describe.payload.streamIndex).toBe(2);

    const result = await integration.runTask(describe);

    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes('/Subtitles/')),
    ).toBe(false);
    const { content } = result.output[0];
    expect(content.body).toBe(`${describe.payload.info}\n\nTrees can walk.`);
    expect(content.body).not.toContain('Old description');
    expect(content.metadata.infoHash).toBe(describe.payload.infoHash);
    expect(content.metadata.cues).toHaveLength(1);
  });

  it('adds a description to a subtitle record saved before descriptions existed', async () => {
    const id = 'jellyfin:ep1:src1:2';
    const states = new Map([
      [
        id,
        stateWith(id, {
          body: 'Trees can walk.',
          metadata: { itemEtag: 'etag-v1', cues: [] },
        }),
      ],
    ]);
    global.fetch = mockFetch([episode()]) as any;
    const integration = makeIntegration({ states, knownIds: [id] });
    const [describe] = tasksOf(
      await listItems(integration),
      'describeSubtitle',
    );

    const result = await integration.runTask(describe);

    expect(result.output[0].content.body).toBe(
      `${describe.payload.info}\n\nTrees can walk.`,
    );
  });

  it('downloads the subtitle when there is nothing stored to rebuild from', async () => {
    global.fetch = mockFetch([]) as any;
    const integration = makeIntegration();
    const payload = new JellyfinTaskPayload({
      itemId: 'ep1',
      mediaSourceId: 'src1',
      streamIndex: 2,
      itemName: 'Albania',
      info: 'QI - S01E08 - Albania',
      infoHash: 'hash',
    });

    const result = await integration.runTask(
      new JellyfinTask('describeSubtitle', payload),
    );

    expect(result.output[0].content.body).toBe(
      'QI - S01E08 - Albania\n\nTrees can walk.',
    );
  });

  it('removes the description-only record once the item gains subtitles', async () => {
    global.fetch = mockFetch([episode()]) as any;

    const result = await listItems(
      makeIntegration({ knownIds: ['jellyfin:ep1:info'] }),
    );

    expect(result.output.map((output) => [output.id, output.deleted])).toEqual([
      ['jellyfin:ep1:info', true],
    ]);
    expect(tasksOf(result, 'downloadSubtitle')).toHaveLength(1);
  });

  describe('with descriptions off', () => {
    it('indexes subtitles alone and saves no description-only records', async () => {
      global.fetch = mockFetch([episode(), noSubtitles()]) as any;

      const result = await listItems(
        makeIntegration({ indexDescriptions: false }),
      );

      const [download] = tasksOf(result, 'downloadSubtitle');
      expect(download.payload.info).toBe('');
      expect(download.payload.infoHash).toBe('');
      expect(result.output).toEqual([]);
    });

    it('removes description-only records saved while they were on', async () => {
      global.fetch = mockFetch([noSubtitles()]) as any;

      const result = await listItems(
        makeIntegration({
          indexDescriptions: false,
          knownIds: ['jellyfin:ep2:info'],
        }),
      );

      expect(result.output.map((output) => output.id)).toEqual([
        'jellyfin:ep2:info',
      ]);
      expect(result.output[0].deleted).toBe(true);
    });

    it('takes the description back off subtitle records without downloading them again', async () => {
      const id = 'jellyfin:ep1:src1:2';
      const states = new Map([
        [
          id,
          stateWith(id, {
            body: 'Old description\n\nTrees can walk.',
            metadata: {
              itemEtag: 'etag-v1',
              infoHash: 'old-hash',
              infoChars: 'Old description\n\n'.length,
            },
          }),
        ],
      ]);
      global.fetch = mockFetch([episode()]) as any;
      const integration = makeIntegration({
        states,
        knownIds: [id],
        indexDescriptions: false,
      });
      const [describe] = tasksOf(
        await listItems(integration),
        'describeSubtitle',
      );

      const result = await integration.runTask(describe);

      expect(result.output[0].content.body).toBe('Trees can walk.');
      expect(result.output[0].content.metadata.infoChars).toBe(0);
    });
  });
});
