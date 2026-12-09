import { INestApplication } from '@nestjs/common';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { OpenSearchContentService } from '../../../src/v1/user-integration-content/opensearch-content.service';
import { UserIntegrationService } from '../../../src/v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../../src/v1/user-integration-content/user-integration-content.service';
import { IntegrationLoaderService } from '../../../src/common/integration-loader/integration-loader.service';
import { PollingService } from '../../../src/integration/_polling/polling.service';
import { UserIntegrationContentLookup } from '../../../src/integration/_polling/content-lookup';
import { UserIntegrationSyncStatus } from '../../../src/v1/user-integration/entities/user-integration.entity';
import {
  TrelloIntegration,
  TrelloTask,
  TrelloTaskPayload,
} from '../../../src/integration/trello/src/main';

/**
 * Runs the Trello integration through the real save path: PollingService,
 * ContentReconciliationService, sync_state and Postgres. Trello's HTTP API is
 * the only fake - global.fetch answers api.trello.com from `trello` below and
 * passes every other request through. runSyncPass mirrors what
 * PollingProcessor does per task, without the queue in between.
 */
describe('Trello update/delete reconciliation (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let userId: string;

  let indexOneSpy: jest.SpyInstance;
  let deleteOneSpy: jest.SpyInstance;

  let pollingService: PollingService;
  let userIntegrationService: UserIntegrationService;
  let userIntegrationContentService: UserIntegrationContentService;
  let integrationLoaderService: IntegrationLoaderService;

  const realFetch = global.fetch;
  // What the fake Trello serves; tests change it between syncs
  let trello: {
    boardActivity: string;
    cards: any[];
    comments: any[];
  };
  let trelloRequests: string[];

  beforeAll(async () => {
    options = await App.init();
    app = options.app;

    const embeddingOpenSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(embeddingOpenSearchService, 'indexChunks')
      .mockResolvedValue(undefined);
    jest
      .spyOn(embeddingOpenSearchService, 'deleteChunksByContentId')
      .mockResolvedValue(undefined);

    const openSearchContentService = app.get(OpenSearchContentService);
    indexOneSpy = jest
      .spyOn(openSearchContentService, 'indexOne')
      .mockResolvedValue(undefined);
    deleteOneSpy = jest
      .spyOn(openSearchContentService, 'deleteOne')
      .mockResolvedValue(undefined);

    pollingService = app.get(PollingService);
    userIntegrationService = app.get(UserIntegrationService);
    userIntegrationContentService = app.get(UserIntegrationContentService);
    integrationLoaderService = app.get(IntegrationLoaderService);

    global.fetch = (async (input: any, init?: any) => {
      const url = new URL(String(input));
      if (url.hostname !== 'api.trello.com') {
        return realFetch(input, init);
      }
      trelloRequests.push(url.pathname);
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => trelloResponse(url.pathname),
      } as any;
    }) as any;

    await App.clearDatabase();
  });

  afterAll(async () => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    userId = values.user.id;
    trello = {
      boardActivity: '2026-12-09T00:00:00.000Z',
      cards: [card('c1', 'Add password reset'), card('c2', 'Fix sidebar')],
      comments: [],
    };
    trelloRequests = [];
    indexOneSpy.mockClear();
    deleteOneSpy.mockClear();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function card(id: string, name: string) {
    return {
      id: `6aa952be3d34c78ff15d0${id}`.slice(0, 24),
      name,
      desc: `Details for ${name}`,
      idList: 'l1',
      labels: [],
      url: `https://trello.com/c/${id}`,
      shortLink: id,
      members: [],
      checklists: [],
      attachments: [],
    };
  }

  function trelloResponse(path: string): any {
    if (path === '/1/members/me/boards') {
      return [
        {
          id: 'b1',
          name: 'Yew Search',
          url: 'https://trello.com/b/eeXNaXff',
          shortLink: 'eeXNaXff',
          dateLastActivity: trello.boardActivity,
        },
      ];
    }
    if (path === '/1/boards/b1/lists') {
      return [{ id: 'l1', name: 'Do Next' }];
    }
    if (path === '/1/boards/b1/cards') {
      return trello.cards;
    }
    if (path === '/1/boards/b1/actions') {
      return trello.comments;
    }
    throw new Error(`Unexpected Trello request ${path}`);
  }

  async function createTrelloIntegration(): Promise<string> {
    const integration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'trello',
        credentials: { apiKey: 'key', token: 'token', boards: '' },
        config: {},
        syncStatus: UserIntegrationSyncStatus.ACTIVE,
        pollIntervalMinutes: 15,
        syncState: {},
      }),
    );
    return integration.id;
  }

  async function runSyncPass(userIntegrationId: string): Promise<void> {
    const userIntegration =
      await userIntegrationService.readOnePolling(userIntegrationId);
    const loaded = integrationLoaderService.get('trello');
    expect(loaded).toBeDefined();

    const contentLookup = new UserIntegrationContentLookup(
      userIntegrationContentService,
      userIntegrationId,
    );
    const integration = new TrelloIntegration(
      {
        ...(userIntegration.credentials as any),
        __config: userIntegration.config || {},
        __syncState: userIntegration.syncState || {},
      },
      contentLookup.exists,
      undefined,
      userIntegrationId,
      undefined,
      contentLookup.readStates,
      loaded!.manifest,
      contentLookup.knownExternalIdsByPrefix,
    );

    const queue: TrelloTask[] = [
      new TrelloTask('start', new TrelloTaskPayload()),
    ];
    while (queue.length > 0) {
      const task = queue.shift() as TrelloTask;
      const result = await integration.runTask(task);
      if (result.output.length > 0) {
        await pollingService.saveOutput(
          userIntegrationId,
          loaded!.manifest.version,
          result.output,
        );
      }
      if (result.syncState) {
        await pollingService.updateSyncState(
          userIntegrationId,
          result.syncState,
        );
      }
      if (result.tasks?.length) {
        queue.push(...(result.tasks as TrelloTask[]));
      }
    }
  }

  async function rows(userIntegrationId: string) {
    return options.dataSource.query(
      `SELECT id, external_id, content, deleted_at
       FROM user_integration_content
       WHERE user_integration_id = $1
       ORDER BY external_id, created_at`,
      [userIntegrationId],
    );
  }

  it('saves one row per card on the first sync and remembers the board', async () => {
    const userIntegrationId = await createTrelloIntegration();
    await runSyncPass(userIntegrationId);

    const saved = await rows(userIntegrationId);
    expect(saved.map((row: any) => row.content.title)).toEqual([
      'Add password reset',
      'Fix sidebar',
    ]);
    expect(saved[0].external_id).toMatch(/^trello:b1:/);
    expect(saved[0].content.body).toContain('List: Do Next');
    expect(indexOneSpy).toHaveBeenCalledTimes(2);

    const [{ sync_state }] = await options.dataSource.query(
      'SELECT sync_state FROM user_integration WHERE id = $1',
      [userIntegrationId],
    );
    expect(sync_state['board:b1'].activity).toBe(trello.boardActivity);
  });

  it('does not read a board again when Trello reports no new activity', async () => {
    const userIntegrationId = await createTrelloIntegration();
    await runSyncPass(userIntegrationId);

    trelloRequests = [];
    await runSyncPass(userIntegrationId);

    expect(trelloRequests).toEqual(['/1/members/me/boards']);
  });

  it('updates a card with a new comment in place', async () => {
    const userIntegrationId = await createTrelloIntegration();
    await runSyncPass(userIntegrationId);
    const before = await rows(userIntegrationId);

    trello.boardActivity = '2026-12-09T01:00:00.000Z';
    trello.comments = [
      {
        id: 'a1',
        date: '2026-12-09T01:00:00.000Z',
        data: {
          text: 'Use an existing MX server',
          card: { id: trello.cards[0].id },
        },
        memberCreator: { fullName: 'Alan James' },
      },
    ];
    indexOneSpy.mockClear();
    await runSyncPass(userIntegrationId);

    const after = await rows(userIntegrationId);
    expect(after).toHaveLength(2);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].content.body).toContain('Use an existing MX server');
    // Only the card that changed is saved again
    expect(indexOneSpy).toHaveBeenCalledTimes(1);
  });

  it('removes an archived card from search', async () => {
    const userIntegrationId = await createTrelloIntegration();
    await runSyncPass(userIntegrationId);

    trello.boardActivity = '2026-12-09T02:00:00.000Z';
    trello.cards = [trello.cards[0]];
    await runSyncPass(userIntegrationId);

    const after = await rows(userIntegrationId);
    const archived = after.find(
      (row: any) => row.content.title === 'Fix sidebar',
    );
    expect(archived.deleted_at).not.toBeNull();
    expect(deleteOneSpy).toHaveBeenCalledTimes(1);
  });
});
