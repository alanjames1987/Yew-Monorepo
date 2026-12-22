import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { App } from '../../util/app.module';
import { userMock, createUserAndSessionCookie } from '../../util/user.mock';

import { UserIntegrationContentTaskService } from '../../../src/v1/user-integration-content-task/user-integration-content-task.service';
import { UserIntegrationContentTaskEntity } from '../../../src/v1/user-integration-content-task/entities/user-integration-content-task.entity';

/**
 * The producer (createQueued) and the queue mirror (recordQueued/markActive)
 * can both create the live row for one job at the same moment. Each answers a
 * duplicate with ON CONFLICT DO NOTHING instead of a failed insert, so none of
 * these throw and the job ends with exactly one live row.
 */
describe('Task ledger live-row de-dup (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let app: INestApplication;
  let tasks: UserIntegrationContentTaskService;
  let taskRepository: Repository<UserIntegrationContentTaskEntity>;
  let userId: string;

  beforeAll(async () => {
    options = await App.init();
    app = options.app;
    tasks = app.get(UserIntegrationContentTaskService);
    taskRepository = app.get(
      getRepositoryToken(UserIntegrationContentTaskEntity),
    );
  });

  beforeEach(async () => {
    await App.clearDatabase();
    const values = await createUserAndSessionCookie({
      options,
      user: userMock.user,
    });
    userId = values.user.id;
  });

  afterAll(async () => {
    await App.close();
  });

  const input = (bullJobId: string) => ({
    bullJobId,
    userId,
    userIntegrationId: null,
    integrationDomain: 'crawler',
    taskType: 'crawlPage',
    payload: { url: 'https://example.com/' },
  });

  const rowsFor = (bullJobId: string) =>
    taskRepository.find({
      where: { bullJobId },
      order: { createdAt: 'ASC' },
    });

  it('queues a job once and says so the second time', async () => {
    expect(await tasks.createQueued(input('job-a'))).toBe(true);
    expect(await tasks.createQueued(input('job-a'))).toBe(false);
    await tasks.recordQueued(input('job-a'));

    const rows = await rowsFor('job-a');
    expect(rows.map((row) => row.status)).toEqual(['queued']);
  });

  it('keeps one live row when the producer and the mirror race', async () => {
    const results = await Promise.all([
      tasks.createQueued(input('job-b')),
      tasks.recordQueued(input('job-b')),
      tasks.createQueued(input('job-b')),
      tasks.recordQueued(input('job-b')),
    ]);

    expect(
      results.filter((created) => created === true).length,
    ).toBeLessThanOrEqual(1);
    expect(await rowsFor('job-b')).toHaveLength(1);
  });

  it('an active event racing the queued insert advances the one row', async () => {
    await Promise.all([
      tasks.createQueued(input('job-c')),
      tasks.markActive({ ...input('job-c'), attemptsMade: 0 }),
    ]);

    const rows = await rowsFor('job-c');
    expect(rows).toHaveLength(1);
    // Whichever landed first, the active event wins or is still to be
    // applied over a queued row - never a second live row.
    expect(['queued', 'active']).toContain(rows[0].status);

    await tasks.markActive(input('job-c'));
    const [row] = await rowsFor('job-c');
    expect(row.status).toBe('active');
    expect(row.startedAt).not.toBeNull();
  });

  it('can queue the same job again once the earlier run finished', async () => {
    expect(await tasks.createQueued(input('job-d'))).toBe(true);
    await tasks.markActive(input('job-d'));
    await tasks.markCompleted({ ...input('job-d'), outputCount: 3 });

    expect(await tasks.createQueued(input('job-d'))).toBe(true);

    const rows = await rowsFor('job-d');
    expect(rows.map((row) => row.status)).toEqual(['completed', 'queued']);
    expect(rows[0].outputCount).toBe(3);
    expect(rows[0].finishedAt).not.toBeNull();
  });

  it('an active event with no queued row creates it as active', async () => {
    await tasks.markActive(input('job-e'));
    const rows = await rowsFor('job-e');
    expect(rows.map((row) => row.status)).toEqual(['active']);
  });
});
