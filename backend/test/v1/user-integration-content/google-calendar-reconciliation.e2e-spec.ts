const mockEventsList = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: jest.fn().mockImplementation(() => ({
        setCredentials: jest.fn(),
      })),
    },
    calendar: jest.fn().mockImplementation(() => ({
      events: { list: mockEventsList },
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
  GoogleCalendarIntegration,
  GoogleCalendarTask,
  GoogleCalendarTaskPayload,
} from '../../../src/integration/google-calendar/src/main';

/**
 * Exercises the real update/delete reconciliation pipeline for Google
 * Calendar end to end, the same way ftp-reconciliation.e2e-spec.ts does for
 * FTP - except Calendar goes through Google's `googleapis` SDK rather than
 * a plain protocol, so there's no faithful disposable fake server to stand
 * up here. `googleapis` is mocked at the module boundary instead (the same
 * mechanism google-calendar/test/test.ts already uses for its unit tests),
 * while everything downstream of that call - PollingService,
 * ContentReconciliationService, real Postgres, real embedding generation
 * via fake-llm-server.ts - runs for real. This is the realistic ceiling for
 * a third-party-API-backed integration: the mocked seam moves from
 * "integration output -> reconciliation" (already covered by existing unit
 * tests) to "Google's API response -> integration output", and this test
 * covers what's left - the output actually landing correctly in the
 * database.
 *
 * As with the FTP e2e test, there's no Bull/Redis-driven queue here -
 * `runSyncPass` is a direct mirror of what PollingProcessor.handleTask does
 * per task (including saving syncState after saveOutput, same order the
 * processor uses), just without Bull in between.
 *
 * The OAuth user_integration row is seeded directly via the repository
 * (bypassing the real OAuth redirect/exchange flow), matching the existing
 * convention in user-integration/oauth-reauth.e2e-spec.ts for OAuth-type
 * integrations in e2e tests.
 */
describe('Google Calendar update/delete reconciliation (e2e)', () => {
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
    mockEventsList.mockReset();
    // Fallback for any call beyond the ones a test explicitly queues (e.g.
    // the trailing extendWindow task every incremental sync queues once
    // real time has moved the window forward even slightly) - an empty
    // page is always a safe, inert response.
    mockEventsList.mockResolvedValue({
      data: { items: [], timeZone: 'America/New_York' },
    });
    indexOneSpy.mockClear();
    deleteOneSpy.mockClear();
    indexChunksSpy.mockClear();
    deleteChunksSpy.mockClear();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  function listResponse(items: any[], extra: Record<string, any> = {}) {
    return { data: { items, timeZone: 'America/New_York', ...extra } };
  }

  // Starts tomorrow - comfortably inside the default 180-day maxFutureDays
  // window regardless of when this test actually runs, no fake timers
  // needed.
  function calendarEvent(overrides: Record<string, any> = {}) {
    const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    return {
      id: 'evt1',
      status: 'confirmed',
      htmlLink: 'https://www.google.com/calendar/event?eid=evt1',
      updated: new Date().toISOString(),
      summary: 'Dentist appointment',
      // Default description is long enough (with the formatted date line)
      // to clear MIN_EMBEDDABLE_BODY_LENGTH (120 chars, see
      // embedding-indexer.service.ts) so tests asserting indexChunks was
      // called actually exercise that path.
      description:
        'Reminder: please bring your insurance card and arrive fifteen minutes early to fill out the new patient paperwork before the appointment begins.',
      start: { dateTime: start.toISOString(), timeZone: 'UTC' },
      end: { dateTime: end.toISOString(), timeZone: 'UTC' },
      ...overrides,
    };
  }

  async function createCalendarIntegration(): Promise<string> {
    const integration = await options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'google-calendar',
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
    // readOnePolling (not readOne) - the only read path that includes
    // decrypted credentials, same reasoning as the FTP e2e test.
    const userIntegration =
      await userIntegrationService.readOnePolling(userIntegrationId);
    const integrationVersion =
      integrationLoaderService.get('google-calendar')?.manifest.version ??
      'unknown';
    const manifest = integrationLoaderService.get('google-calendar')
      ?.manifest as any;

    const contentLookup = new UserIntegrationContentLookup(
      userIntegrationContentService,
      userIntegrationId,
    );

    const integrationInputCredentials = {
      ...(userIntegration.credentials as any),
      __config: userIntegration.config || {},
      __syncState: userIntegration.syncState || {},
    };

    const integration = new GoogleCalendarIntegration(
      integrationInputCredentials as any,
      contentLookup.exists,
      undefined,
      userIntegrationId,
      undefined,
      contentLookup.readStates,
      manifest,
    );

    const queue: GoogleCalendarTask[] = [
      new GoogleCalendarTask('start', new GoogleCalendarTaskPayload({})),
    ];

    await integration.initialize();
    while (queue.length > 0) {
      const task = queue.shift() as GoogleCalendarTask;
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

  it('creates content and embeddings for new events on the first sync', async () => {
    mockEventsList.mockResolvedValueOnce(
      listResponse(
        [
          calendarEvent({ id: 'evt1' }),
          calendarEvent({ id: 'evt2', summary: 'Standup' }),
        ],
        {
          nextSyncToken: 'tok-1',
        },
      ),
    );

    const userIntegrationId = await createCalendarIntegration();
    const embeddingConfigId = await createEmbeddingConfig();
    await attachEmbeddingConfig(userIntegrationId, embeddingConfigId);

    await runSyncPass(userIntegrationId);

    const rows = await options.dataSource.query(
      'SELECT external_id, deleted_at FROM user_integration_content WHERE user_integration_id = $1 ORDER BY external_id',
      [userIntegrationId],
    );
    expect(rows.map((row: any) => row.external_id)).toEqual([
      'primary:evt1',
      'primary:evt2',
    ]);
    expect(rows.every((row: any) => row.deleted_at === null)).toBe(true);
    expect(indexOneSpy).toHaveBeenCalledTimes(2);
    expect(indexChunksSpy).toHaveBeenCalled();
  });

  it('updates a changed event in place on the next sync instead of creating a new row', async () => {
    mockEventsList.mockResolvedValueOnce(
      listResponse([calendarEvent({ summary: 'Dentist appointment' })], {
        nextSyncToken: 'tok-1',
      }),
    );
    const userIntegrationId = await createCalendarIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'primary:evt1'],
    );
    expect(before).toHaveLength(1);
    expect(before[0].content.title).toBe('Dentist appointment');

    mockEventsList.mockResolvedValueOnce(
      listResponse(
        [calendarEvent({ summary: 'Dentist appointment (rescheduled)' })],
        { nextSyncToken: 'tok-2' },
      ),
    );
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'primary:evt1'],
    );
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].content.title).toBe('Dentist appointment (rescheduled)');
  });

  it('soft-deletes a cancelled event on the next sync', async () => {
    mockEventsList.mockResolvedValueOnce(
      listResponse([calendarEvent()], { nextSyncToken: 'tok-1' }),
    );
    const userIntegrationId = await createCalendarIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'primary:evt1'],
    );
    expect(before[0].deleted_at).toBeNull();

    mockEventsList.mockResolvedValueOnce(
      listResponse([{ id: 'evt1', status: 'cancelled' }], {
        nextSyncToken: 'tok-2',
      }),
    );
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, 'primary:evt1'],
    );
    expect(after[0].deleted_at).not.toBeNull();
    expect(deleteOneSpy).toHaveBeenCalled();
  });
});
