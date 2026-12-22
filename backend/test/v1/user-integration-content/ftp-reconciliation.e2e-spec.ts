import { readFileSync } from 'fs';
import { join } from 'path';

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

import { FakeFtpServer, startFakeFtpServer } from '../../util/fake-ftp-server';

import { EmbeddingOpenSearchService } from '../../../src/v1/embedding-config/embedding-opensearch.service';
import { OpenSearchContentService } from '../../../src/v1/user-integration-content/opensearch-content.service';
import { UserIntegrationService } from '../../../src/v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../../src/v1/user-integration-content/user-integration-content.service';
import { IntegrationLoaderService } from '../../../src/common/integration-loader/integration-loader.service';
import { PollingService } from '../../../src/integration/_polling/polling.service';
import { UserIntegrationContentLookup } from '../../../src/integration/_polling/content-lookup';
import {
  FtpIntegration,
  FtpTask,
  FtpTaskPayload,
} from '../../../src/integration/ftp/src/main';

/**
 * Exercises the real update/delete reconciliation pipeline for FTP end to
 * end: a real (disposable) FTP server via ftp-srv - not a mock, so
 * basic-ftp's control connection, LIST parsing, and passive-mode data
 * connection all run for real - a real Postgres write path through
 * PollingService -> ContentReconciliationService, and real embedding
 * generation via a local fake OpenAI-compatible server
 * (fake-llm-server.ts). OpenSearch is not available in this e2e
 * environment (.env.test doesn't set OPENSEARCH_HOST, same gap
 * embedding-config.e2e-spec.ts works around) - its writes are stubbed and
 * asserted on instead of hitting a real index.
 *
 * There's deliberately no Bull/Redis-driven queue here: `.env.test` sets
 * INTEGRATIONS_ENABLED=false (PollingProcessor would just no-op on real
 * jobs), and this codebase's e2e convention already bypasses the queue for
 * setup (see user-integration-content/read-many.e2e-spec.ts inserting rows
 * directly). `runSyncPass` below is a direct, line-by-line mirror of what
 * PollingProcessor.handleTask does per task - load the integration, run
 * the task, save its output, follow any tasks it returns - just without
 * Bull in between, which exercises the exact same integration and
 * reconciliation code deterministically instead of waiting on queue
 * timing.
 */
describe('FTP update/delete reconciliation (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let cookie: string;
  let llm: FakeLlmServer;
  let ftp: FakeFtpServer;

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
    ftp = await startFakeFtpServer();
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
    await ftp.close();
  });

  beforeEach(async () => {
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    cookie = values.cookie;
    indexOneSpy.mockClear();
    deleteOneSpy.mockClear();
    indexChunksSpy.mockClear();
    deleteChunksSpy.mockClear();
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  async function runSyncPass(userIntegrationId: string): Promise<void> {
    // readOnePolling (not readOne) - the only read path that includes
    // decrypted credentials, since readOne's caller is normally a
    // user-scoped request that must never see them back.
    const userIntegration =
      await userIntegrationService.readOnePolling(userIntegrationId);
    const integrationVersion =
      integrationLoaderService.get('ftp')?.manifest.version ?? 'unknown';

    const contentLookup = new UserIntegrationContentLookup(
      userIntegrationContentService,
      userIntegrationId,
    );

    const integration = new FtpIntegration(
      userIntegration.credentials as any,
      contentLookup.exists,
      undefined,
      userIntegrationId,
      undefined,
      contentLookup.readStates,
      undefined,
      contentLookup.knownExternalIdsByPrefix,
    );

    const queue: FtpTask[] = [new FtpTask('start', new FtpTaskPayload({}))];

    try {
      await integration.initialize();
      while (queue.length > 0) {
        const task = queue.shift() as FtpTask;
        const result = await integration.runTask(task);
        if (result.output.length > 0) {
          await pollingService.saveOutput(
            userIntegrationId,
            integrationVersion,
            result.output,
          );
        }
        if (result.tasks?.length) {
          queue.push(...result.tasks);
        }
      }
    } finally {
      await integration.shutdown();
    }
  }

  async function createFtpIntegration(
    overrides: Record<string, any> = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/user-integration')
      .set('Cookie', cookie)
      .send({
        integrationDomain: 'ftp',
        credentials: {
          host: ftp.host,
          port: ftp.port,
          username: ftp.username,
          password: ftp.password,
          baseLocation: ftp.baseLocation,
          recursive: 'false',
          // 'always' makes update-detection deterministic regardless of
          // filesystem mtime/size resolution - every known file is
          // re-downloaded and diffed every sync pass.
          refreshMode: 'always',
          ...overrides,
        },
      })
      .expect(201);
    return response.body.result.id;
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

  it('creates content and embeddings for new files on the first sync', async () => {
    // File content must clear MIN_EMBEDDABLE_BODY_LENGTH (120 chars, see
    // embedding-indexer.service.ts) so this test's indexChunks assertion
    // actually exercises that path - unlike the other tests below, which
    // don't assert on indexChunks and can stay short.
    await ftp.writeFile(
      'alpha.txt',
      'alpha content, padded out well past the minimum embeddable length so the real chunk-and-index path actually executes in this test.',
    );
    await ftp.writeFile(
      'beta.txt',
      'beta content, padded out well past the minimum embeddable length so the real chunk-and-index path actually executes in this test.',
    );

    const userIntegrationId = await createFtpIntegration();
    const embeddingConfigId = await createEmbeddingConfig();
    await attachEmbeddingConfig(userIntegrationId, embeddingConfigId);

    await runSyncPass(userIntegrationId);

    const rows = await options.dataSource.query(
      'SELECT external_id, deleted_at FROM user_integration_content WHERE user_integration_id = $1 ORDER BY external_id',
      [userIntegrationId],
    );
    expect(rows.map((row: any) => row.external_id)).toEqual([
      '/alpha.txt',
      '/beta.txt',
    ]);
    expect(rows.every((row: any) => row.deleted_at === null)).toBe(true);
    expect(indexOneSpy).toHaveBeenCalledTimes(2);
    expect(indexChunksSpy).toHaveBeenCalled();
  });

  it('updates a changed file in place on the next sync instead of creating a new row', async () => {
    await ftp.writeFile('alpha.txt', 'version one');
    const userIntegrationId = await createFtpIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, '/alpha.txt'],
    );
    expect(before).toHaveLength(1);

    await ftp.writeFile('alpha.txt', 'version two, now longer');
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT id, content FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, '/alpha.txt'],
    );
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].content.body).toBe('version two, now longer');
  });

  it('soft-deletes a removed file on the next sync', async () => {
    await ftp.writeFile('alpha.txt', 'will be removed');
    const userIntegrationId = await createFtpIntegration();
    await runSyncPass(userIntegrationId);

    const before = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, '/alpha.txt'],
    );
    expect(before[0].deleted_at).toBeNull();

    await ftp.removeFile('alpha.txt');
    await runSyncPass(userIntegrationId);

    const after = await options.dataSource.query(
      'SELECT deleted_at FROM user_integration_content WHERE user_integration_id = $1 AND external_id = $2',
      [userIntegrationId, '/alpha.txt'],
    );
    expect(after[0].deleted_at).not.toBeNull();
    expect(deleteOneSpy).toHaveBeenCalled();
  });

  it('reads documents, and keeps one it cannot read without its text', async () => {
    for (const filename of ['sample.pdf', 'sample.docx', 'scanned.pdf']) {
      await ftp.writeFile(
        filename,
        readFileSync(join(__dirname, '../../fixtures/file-text', filename)),
      );
    }
    await ftp.writeFile('long.txt', `${'word '.repeat(20000)}lastword`);

    const userIntegrationId = await createFtpIntegration({
      refreshMode: 'new_only',
    });
    await runSyncPass(userIntegrationId);

    const rows = await options.dataSource.query(
      `SELECT external_id, searchable_text, content->'metadata'->>'textFailure' AS failure
       FROM user_integration_content WHERE user_integration_id = $1`,
      [userIntegrationId],
    );
    const byPath = new Map<string, any>(
      rows.map((row: any) => [row.external_id, row]),
    );
    expect(byPath.get('/sample.pdf').searchable_text).toContain(
      'Signed on the second page',
    );
    expect(byPath.get('/sample.docx').searchable_text).toContain('Contoso');
    expect(byPath.get('/long.txt').searchable_text).toContain('lastword');
    expect(byPath.get('/scanned.pdf')).toMatchObject({
      searchable_text: 'scanned.pdf /scanned.pdf',
      failure: 'no-text',
    });

    // Nothing changed, so nothing is downloaded or saved again - including
    // the file with no text
    indexOneSpy.mockClear();
    const runTaskSpy = jest.spyOn(FtpIntegration.prototype, 'runTask');
    await runSyncPass(userIntegrationId);
    const taskTypes = runTaskSpy.mock.calls.map(([task]) => task.type);
    runTaskSpy.mockRestore();
    expect(taskTypes).toEqual(['start']);
    expect(indexOneSpy).not.toHaveBeenCalled();
  });

  it('soft-deletes the files of a removed folder on the next sync', async () => {
    await ftp.writeFile('kept.txt', 'stays');
    await ftp.writeFile('old/deep/report.txt', 'goes away');
    const userIntegrationId = await createFtpIntegration({
      recursive: 'true',
    });
    await runSyncPass(userIntegrationId);

    await ftp.removeDirectory('old');
    await runSyncPass(userIntegrationId);

    const rows = await options.dataSource.query(
      'SELECT external_id FROM user_integration_content WHERE user_integration_id = $1 AND deleted_at IS NOT NULL',
      [userIntegrationId],
    );
    expect(rows).toEqual([{ external_id: '/old/deep/report.txt' }]);
  });
});
