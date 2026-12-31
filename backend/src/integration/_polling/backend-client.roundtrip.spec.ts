import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createValidationPipe } from '../../common/dto/validation-pipe';

import { CredentialService } from '../../common/credential/credential.service';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { ResponseInterceptor } from '../../common/dto/responses';
import { IntegrationConfigService } from '../../v1/integration-config/integration-config.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { InternalWorkerController } from '../../v1/internal-worker/internal-worker.controller';
import { applyInternalWorkerBodyLimits } from '../../v1/internal-worker/internal-worker.http';
import { EventEmitter } from 'node:events';

import { TaskRunnerService } from './task-runner.service';
import { ResultIngestQueue } from './result-ingest.queue';
import { TaskEventForwarder } from './task-event-forwarder';

import { BackendClient, BackendClientError } from './backend-client';
import { pollingJobData } from './polling-job.fixture';
import type { TaskOutputJson } from './task-result.service';

// Round trip over real HTTP (Epic Ur41rC5J, Phase 3 step 4): the real
// BackendClient against the real InternalWorkerController, with main.ts's
// URI versioning, ValidationPipe (whitelist) and ResponseInterceptor - so a
// route, DTO or response-shape mismatch between the two halves fails here.
// Only the backend services behind the controller are mocked.

let mockBaseUrl = '';
let mockToken = 'roundtrip-secret';
jest.mock('../../common/config/secrets', () => ({
  get BACKEND_INTERNAL_URL() {
    return mockBaseUrl;
  },
  HTTP_PORT: '0',
  get WORKER_API_TOKEN() {
    return mockToken;
  },
}));

const UI_ID = '0192f0a4-0000-7000-8000-000000000001';
const USER_ID = '0192f0a4-0000-7000-8000-000000000002';

describe('BackendClient <-> InternalWorkerController round trip', () => {
  let app: INestApplication;
  let client: BackendClient;
  const contentService = {
    readMany: jest.fn(),
    readLatestByExternalIds: jest.fn(),
    readKnownExternalIdsByPrefix: jest.fn(),
  };
  const integrationConfigService = { getCredentialsForInjection: jest.fn() };
  const userIntegrationService = {
    updateOne: jest.fn(),
    readOnePolling: jest.fn(),
  };
  const credentialService = {
    tryAcquireRefreshLock: jest.fn(),
    completeRefresh: jest.fn(),
    releaseRefreshLock: jest.fn(),
    isRefreshLocked: jest.fn(),
    readCredentials: jest.fn(),
  };
  // The API's TaskRunnerService, as TaskMirrorService listens to it.
  const apiTaskRunner = new EventEmitter();
  const resultIngest = { apply: jest.fn().mockResolvedValue(undefined) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [InternalWorkerController],
      providers: [
        { provide: UserIntegrationContentService, useValue: contentService },
        {
          provide: IntegrationConfigService,
          useValue: integrationConfigService,
        },
        { provide: UserIntegrationService, useValue: userIntegrationService },
        { provide: CredentialService, useValue: credentialService },
        {
          provide: CustomLoggerService,
          useValue: { logWithContext: jest.fn(), warnWithContext: jest.fn() },
        },
        {
          provide: ContextService,
          useValue: { getLoggingContext: () => ({}) },
        },
        { provide: TaskRunnerService, useValue: apiTaskRunner },
        { provide: ResultIngestQueue, useValue: resultIngest },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    // Mirror main.ts.
    app.use((req: any, _res: any, next: any) => {
      req.requestId = 'req-1';
      req.start = new Date();
      next();
    });
    applyInternalWorkerBodyLimits(app);
    app.enableVersioning({ type: VersioningType.URI });
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.listen(0, '127.0.0.1');
    mockBaseUrl = await app.getUrl();
    client = new BackendClient();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockToken = 'roundtrip-secret';
  });

  it('content lookups', async () => {
    contentService.readMany.mockResolvedValue({
      results: [{ externalId: 'a' }],
    });
    contentService.readLatestByExternalIds.mockResolvedValue(
      new Map([
        [
          'a',
          {
            externalTimestamp: new Date('2026-11-19T06:00:00Z'),
            createdAt: new Date('2026-11-18T06:00:00Z'),
            content: { metadata: { itemEtag: 'e1' } },
            searchableText: 'hello',
          },
        ],
      ]),
    );
    contentService.readKnownExternalIdsByPrefix.mockResolvedValue(
      new Set(['jellyfin:x']),
    );
    const lookup = client.contentLookupFor(UI_ID);

    await expect(lookup.exists(['a', 'b'])).resolves.toEqual(new Set(['a']));
    const states = await lookup.readStates(['a']);
    expect(states.get('a')).toEqual({
      externalId: 'a',
      externalTimestamp: new Date('2026-11-19T06:00:00Z'),
      createdAt: new Date('2026-11-18T06:00:00Z'),
      content: { metadata: { itemEtag: 'e1' } },
      searchableText: 'hello',
    });
    await expect(lookup.knownExternalIdsByPrefix('jellyfin:')).resolves.toEqual(
      new Set(['jellyfin:x']),
    );
    expect(contentService.readMany).toHaveBeenCalledWith({
      caller: expect.objectContaining({ kind: 'system' }),
      inUserIntegrationIds: [UI_ID],
      inExternalIds: ['a', 'b'],
    });
  });

  it('large id lists (a Jellyfin page) stay under the default body limit', async () => {
    // ~5000 ids of ~70 chars is ~375kb of JSON - over Express's 100kb
    // default, which returned HTTP 413 in prod before batching.
    const ids = Array.from(
      { length: 5000 },
      (_, i) =>
        `jellyfin:7ca80c48-6226-49a9-8877-cd1d62310377:item-${i}:subtitle-3`,
    );
    contentService.readMany.mockImplementation(async ({ inExternalIds }) => ({
      results: inExternalIds
        .filter((id: string) => id.endsWith('7:subtitle-3'))
        .map((externalId: string) => ({ externalId })),
    }));
    contentService.readLatestByExternalIds.mockImplementation(
      async ({ externalIds }) =>
        new Map(
          externalIds.map((id: string) => [
            id,
            {
              externalTimestamp: null,
              createdAt: null,
              content: {},
              searchableText: '',
            },
          ]),
        ),
    );
    const lookup = client.contentLookupFor(UI_ID);

    const found = await lookup.exists(ids);
    expect(found.size).toBe(500);
    const states = await lookup.readStates(ids);
    expect(states.size).toBe(5000);
    expect(contentService.readMany.mock.calls.length).toBeGreaterThan(1);
  });

  it('task events: worker forwarder -> API task runner, in order, no secrets', async () => {
    const workerTaskRunner = new EventEmitter();
    const forwarder = new TaskEventForwarder(
      workerTaskRunner as any,
      client,
      { warnWithContext: jest.fn() } as any,
      { getLoggingContext: () => ({}) } as any,
    );
    forwarder.onModuleInit();
    const received: any[] = [];
    const listener = (event: string) => (job: any, extra?: any) =>
      received.push({ event, job, extra });
    for (const event of ['waiting', 'active', 'completed', 'failed']) {
      apiTaskRunner.on(event, listener(event));
    }
    const job = {
      id: 'job-1',
      data: { userIntegrationId: UI_ID, credentials: { token: 'secret' } },
      attemptsMade: 1,
    };

    workerTaskRunner.emit('active', job);
    workerTaskRunner.emit('completed', job, { outputCount: 2 });
    await forwarder.flush();

    expect(received).toEqual([
      {
        event: 'active',
        job: {
          id: 'job-1',
          data: { userIntegrationId: UI_ID },
          attemptsMade: 1,
        },
        extra: undefined,
      },
      {
        event: 'completed',
        job: {
          id: 'job-1',
          data: { userIntegrationId: UI_ID },
          attemptsMade: 1,
        },
        extra: { outputCount: 2 },
      },
    ]);
    apiTaskRunner.removeAllListeners();
  });

  it('results: a result far over 100kb is accepted and applied', async () => {
    // ~5 MB - over the ingest queue's 3 MB cap, which is exactly when the
    // worker falls back to this route.
    const message = {
      jobId: 'job-9',
      taskType: 'crawlPage',
      jobData: pollingJobData({ userId: USER_ID, userIntegrationId: UI_ID }),
      userIntegrationId: UI_ID,
      integrationVersion: '1.0.0',
      pollIntervalMinutes: 15,
      output: [
        { id: 'a', searchableText: 'x'.repeat(5 * 1024 * 1024) },
      ] as TaskOutputJson[],
      syncState: null,
      tasks: [],
    };

    await client.applyResult(message);

    expect(resultIngest.apply).toHaveBeenCalledTimes(1);
    expect(
      resultIngest.apply.mock.calls[0][0].output[0].searchableText,
    ).toHaveLength(5 * 1024 * 1024);
  });

  it('other routes keep the 100kb default body limit', async () => {
    const response = await fetch(
      `${mockBaseUrl}/v1/internal/worker/content/known-external-ids`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-canknowpy-worker-token': 'roundtrip-secret',
        },
        body: JSON.stringify({
          userIntegrationId: UI_ID,
          prefix: 'x'.repeat(200 * 1024),
        }),
      },
    );
    expect(response.status).toBe(413);
  });

  it('integration config and sync status', async () => {
    integrationConfigService.getCredentialsForInjection.mockResolvedValue({
      clientId: 'c',
    });
    userIntegrationService.readOnePolling.mockResolvedValue({
      organizationId: 'org-1',
    });

    await expect(
      client.getIntegrationConfig(UI_ID, USER_ID, 'gmail'),
    ).resolves.toEqual({ clientId: 'c' });
    // The config of the integration's own organization (Trello ejNdM3Ei)
    expect(
      integrationConfigService.getCredentialsForInjection,
    ).toHaveBeenCalledWith(USER_ID, 'org-1', 'gmail');
    await client.setSyncStatus(UI_ID, 'reauth_required');
    expect(userIntegrationService.updateOne).toHaveBeenCalledWith({
      caller: expect.objectContaining({ kind: 'system' }),
      id: UI_ID,
      syncStatus: 'reauth_required',
    });
  });

  it('OAuth refresh: credentials object survives the whitelist intact', async () => {
    credentialService.tryAcquireRefreshLock.mockResolvedValue({
      lockValue: 'L1',
      credentials: { refresh_token: 'r' },
    });
    credentialService.completeRefresh.mockResolvedValue(true);

    const result = await client.credentialService.getOAuthCredentials(
      UI_ID,
      async (current) => ({ ...current, access_token: 'new', expiry: 123 }),
    );

    expect(result).toEqual({
      refresh_token: 'r',
      access_token: 'new',
      expiry: 123,
    });
    expect(credentialService.completeRefresh).toHaveBeenCalledWith(
      UI_ID,
      'L1',
      {
        refresh_token: 'r',
        access_token: 'new',
        expiry: 123,
      },
    );
  });

  it('rejects a wrong token and invalid bodies', async () => {
    // Client and guard share the mocked secret, so send a bad token raw.
    const wrong = await fetch(
      `${mockBaseUrl}/v1/internal/worker/content/exists`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-canknowpy-worker-token': 'wrong',
        },
        body: JSON.stringify({ userIntegrationId: UI_ID, externalIds: ['a'] }),
      },
    );
    expect(wrong.status).toBe(403);
    const missing = await fetch(
      `${mockBaseUrl}/v1/internal/worker/content/exists`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIntegrationId: UI_ID, externalIds: ['a'] }),
      },
    );
    expect(missing.status).toBe(403);
    expect(contentService.readMany).not.toHaveBeenCalled();

    mockToken = 'roundtrip-secret';
    await expect(
      client.contentLookupFor('not-a-uuid').exists(['a']),
    ).rejects.toThrow(/HTTP 400/);
    // A worker may only set the two failure statuses.
    await expect(client.setSyncStatus(UI_ID, 'active' as any)).rejects.toThrow(
      BackendClientError,
    );
    expect(userIntegrationService.updateOne).not.toHaveBeenCalled();
  });
});
