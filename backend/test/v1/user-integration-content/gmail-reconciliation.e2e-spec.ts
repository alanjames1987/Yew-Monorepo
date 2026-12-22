const mockMessagesList = jest.fn();
const mockMessagesGet = jest.fn();
const mockHistoryList = jest.fn();
const mockGetProfile = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: jest.fn().mockImplementation(() => ({
        setCredentials: jest.fn(),
      })),
    },
    gmail: jest.fn().mockImplementation(() => ({
      users: {
        messages: { list: mockMessagesList, get: mockMessagesGet },
        history: { list: mockHistoryList },
        getProfile: mockGetProfile,
      },
    })),
  },
}));

import { INestApplication } from '@nestjs/common';

import { default as request } from 'supertest';

import { App } from '../../util/app.module';

import { userMock, createUserAndSessionCookie } from '../../util/user.mock';
import { defaultOrganizationId } from '../../util/default-organization';

import {
  FAKE_LLM_API_KEY,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../util/fake-llm-server';

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { OpenSearchContentService } from '../../../src/v1/user-integration-content/opensearch-content.service';
import { UserIntegrationService } from '../../../src/v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../../src/v1/user-integration-content/user-integration-content.service';
import { IntegrationLoaderService } from '../../../src/common/integration-loader/integration-loader.service';
import { PollingService } from '../../../src/integration/_polling/polling.service';
import { UserIntegrationContentLookup } from '../../../src/integration/_polling/content-lookup';
import { UserIntegrationSyncStatus } from '../../../src/v1/user-integration/entities/user-integration.entity';
import {
  GmailIntegration,
  GmailTask,
  GmailTaskPayload,
} from '../../../src/integration/gmail/src/main';

/**
 * Exercises the real update/delete reconciliation pipeline for Gmail end to
 * end, the same way ftp-reconciliation.e2e-spec.ts and
 * google-calendar-reconciliation.e2e-spec.ts do for their integrations.
 * Gmail goes through the same `googleapis` SDK as Calendar, so `googleapis`
 * is mocked at the module boundary (the same mechanism
 * gmail/test/history-sync.ts already uses), while everything downstream -
 * PollingService, ContentReconciliationService, real Postgres, real
 * embedding generation via fake-llm-server.ts - runs for real.
 *
 * `runSyncPass` mirrors PollingProcessor.handleTask per task, same as the
 * other two e2e tests, without Bull in between.
 */
describe('Gmail update/delete reconciliation (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let userId: string;
  let llm: FakeLlmServer;

  let indexOneSpy: jest.SpyInstance;
  let deleteOneSpy: jest.SpyInstance;
  let indexChunksSpy: jest.SpyInstance;
  let deleteChunksSpy: jest.SpyInstance;

  let pollingService: PollingService;
  let userIntegrationService: UserIntegrationService;
  let userIntegrationContentService: UserIntegrationContentService;
  let integrationLoaderService: IntegrationLoaderService;

  beforeAll(async () => {
    llm = await startFakeLlmServer();
    options = await App.init();
    app = options.app;

    const embeddingOpenSearchService = app.get(EmbeddingOpenSearchService);
    jest
      .spyOn(embeddingOpenSearchService, 'provisionIndex')
      .mockResolvedValue(undefined);
    jest
      .spyOn(embeddingOpenSearchService, 'deleteIndex')
      .mockResolvedValue(undefined);
    indexChunksSpy = jest
      .spyOn(embeddingOpenSearchService, 'indexChunks')
      .mockResolvedValue(undefined);
    deleteChunksSpy = jest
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

    await App.clearDatabase();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await App.clearDatabase();
    await App.close();
    await llm.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
    userId = values.user.id;
    mockMessagesList.mockReset();
    mockMessagesGet.mockReset();
    mockHistoryList.mockReset();
    mockGetProfile.mockReset();
    mockGetProfile.mockResolvedValue({ data: { historyId: 'h-initial' } });
    indexOneSpy.mockClear();
    deleteOneSpy.mockClear();
    indexChunksSpy.mockClear();
    deleteChunksSpy.mockClear();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function encodeBody(text: string): string {
    return Buffer.from(text, 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  }

  function gmailMessageData(
    overrides: {
      subject?: string;
      body?: string;
      labelIds?: string[];
    } = {},
  ) {
    return {
      threadId: 'thread-1',
      labelIds: overrides.labelIds ?? ['INBOX'],
      internalDate: String(Date.now()),
      payload: {
        mimeType: 'text/plain',
        headers: [
          { name: 'Subject', value: overrides.subject ?? 'Test subject' },
          { name: 'From', value: 'sender@example.com' },
        ],
        // Default body is long enough to clear MIN_EMBEDDABLE_BODY_LENGTH
        // (120 chars, see embedding-indexer.service.ts) so tests
        // asserting indexChunks was called actually exercise that path.
        body: {
          data: encodeBody(
            overrides.body ??
              'Hello world, this is a test email body padded out well past the minimum embeddable length so the real chunk-and-index path actually executes.',
          ),
        },
      },
    };
  }

  async function createGmailIntegration(): Promise<string> {
    const integration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'gmail',
        credentials: {
          clientId: 'test-client-id',
          clientSecret: 'test-client-secret',
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
        },
        config: {},
        syncStatus: UserIntegrationSyncStatus.ACTIVE,
        pollIntervalMinutes: 15,
        syncState: {},
      }),
    );
    return integration.id;
  }

  async function createEmbeddingConfig(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/embedding-config')
      .set('Cookie', cookie)
      .send({
        organizationId: await defaultOrganizationId(options.dataSource),
        provider: 'openai',
        apiKey: FAKE_LLM_API_KEY,
        model: 'fake-embedding',
        baseUrl: `${llm.url}/v1`,
        name: 'Fake embeddings',
      })
      .expect(201);
    return response.body.result.id;
  }

  async function attachEmbeddingConfig(
    userIntegrationId: string,
    embeddingConfigId: string,
  ): Promise<void> {
    await request(app.getHttpServer())
      .post('/v1/user-integration-embedding-config')
      .set('Cookie', cookie)
      .send({ userIntegrationId, embeddingConfigId })
      .expect(201);
  }

  async function runSyncPass(userIntegrationId: string): Promise<void> {
    const userIntegration =
      await userIntegrationService.readOnePolling(userIntegrationId);
    const integrationVersion =
      integrationLoaderService.get('gmail')?.manifest.version ?? 'unknown';
    const manifest = integrationLoaderService.get('gmail')?.manifest as any;

    const contentLookup = new UserIntegrationContentLookup(
      userIntegrationContentService,
      userIntegrationId,
    );

    const integrationInputCredentials = {
      ...(userIntegration.credentials as any),
      __syncState: userIntegration.syncState || {},
    };

    const integration = new GmailIntegration(
      integrationInputCredentials as any,
      contentLookup.exists,
      undefined,
      userIntegrationId,
      undefined,
      contentLookup.readStates,
      manifest,
    );

    const queue: GmailTask[] = [
      new GmailTask('start', new GmailTaskPayload({})),
    ];

    await integration.initialize();
    while (queue.length > 0) {
      const task = queue.shift() as GmailTask;
      const result = await integration.runTask(task);
      if (result.output.length > 0) {
        await pollingService.saveOutput(
          userIntegrationId,
          integrationVersion,
          result.output,
        );
      }
      // Deliberately after saveOutput, mirroring PollingProcessor.handleTask.
      if (result.syncState) {
        await pollingService.updateSyncState(
          userIntegrationId,
          result.syncState,
        );
      }
      if (result.tasks?.length) {
        queue.push(...result.tasks);
      }
    }
  }

  it('creates content and embeddings for new messages on the first sync', async () => {
    mockMessagesList.mockResolvedValueOnce({
      data: { messages: [{ id: 'msg-1' }, { id: 'msg-2' }] },
    });
    mockMessagesGet.mockImplementation(async (params: any) => ({
      data: gmailMessageData({
        subject: params.id === 'msg-1' ? 'First email' : 'Second email',
      }),
    }));

    const userIntegrationId = await createGmailIntegration();
    const embeddingConfigId = await createEmbeddingConfig();
    await attachEmbeddingConfig(userIntegrationId, embeddingConfigId);

    await runSyncPass(userIntegrationId);

    const rows = await options.dataSource.query(
      'SELECT external_id, deleted_at FROM user_integration_content WHERE user_integration_id = $1 ORDER BY external_id',
      [userIntegrationId],
    );
    expect(rows.map((row: any) => row.external_id)).toEqual(['msg-1', 'msg-2']);
    expect(rows.every((row: any) => row.deleted_at === null)).toBe(true);
    expect(indexOneSpy).toHaveBeenCalledTimes(2);
    expect(indexChunksSpy).toHaveBeenCalled();

    const stored =
      await userIntegrationService.readOnePolling(userIntegrationId);
    expect(stored.syncState).toEqual({ historyId: 'h-initial' });
  });

  it('updates a changed message in place on the next sync instead of creating a new row', async () => {
    mockMessagesList.mockResolvedValueOnce({
      data: { messages: [{ id: 'msg-1' }] },
    });
    mockMessagesGet.mockResolvedValueOnce({
      data: gmailMessageData({ labelIds: ['INBOX', 'UNREAD'] }),
    });
    const userIntegrationId = await createGmailIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'msg-1'],
    );
    expect(before).toHaveLength(1);
    expect(before[0].content.metadata.labelIds).toEqual(['INBOX', 'UNREAD']);

    // Second sync: incremental, via historyId. A label change (not
    // trash/spam) on the known message triggers a redownload.
    mockHistoryList.mockResolvedValueOnce({
      data: {
        history: [
          {
            labelsRemoved: [{ message: { id: 'msg-1' }, labelIds: ['UNREAD'] }],
          },
        ],
        historyId: 'h-next',
      },
    });
    mockMessagesGet.mockResolvedValueOnce({
      data: gmailMessageData({ labelIds: ['INBOX'] }),
    });
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'msg-1'],
    );
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].content.metadata.labelIds).toEqual(['INBOX']);
  });

  it('soft-deletes a message moved to TRASH on the next sync', async () => {
    mockMessagesList.mockResolvedValueOnce({
      data: { messages: [{ id: 'msg-1' }] },
    });
    mockMessagesGet.mockResolvedValueOnce({ data: gmailMessageData() });
    const userIntegrationId = await createGmailIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'msg-1'],
    );
    expect(before[0].deleted_at).toBeNull();

    mockHistoryList.mockResolvedValueOnce({
      data: {
        history: [
          {
            labelsAdded: [{ message: { id: 'msg-1' }, labelIds: ['TRASH'] }],
          },
        ],
        historyId: 'h-next',
      },
    });
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'msg-1'],
    );
    expect(after[0].deleted_at).not.toBeNull();
    expect(deleteOneSpy).toHaveBeenCalled();
    // A direct delete signal never triggers a redownload
    expect(mockMessagesGet).toHaveBeenCalledTimes(1);
  });
});
