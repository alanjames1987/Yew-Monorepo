import { UserIntegrationService } from '../../../src/v1/user-integration/user-integration.service';
import { App } from '../../util/app.module';
import { userMock } from '../../util/user.mock';

// Which integrations the scheduler starts a sync for (Trello 3zn3wFSV)
describe('UserIntegrationService readManyPolling (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let userId: string;

  beforeAll(async () => {
    options = await App.init();
  });

  beforeEach(async () => {
    await App.clearDatabase();
    const user = await options.REPOSITORIES.user.save(
      options.REPOSITORIES.user.create(userMock.user),
    );
    userId = user.id;
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  async function integration(lastSyncAt: Date | null) {
    return options.REPOSITORIES.userIntegration.save(
      options.REPOSITORIES.userIntegration.create({
        userId,
        integrationDomain: 'hello-world',
        credentials: { username: 'alan' },
        pollIntervalMinutes: 15,
        lastSyncAt,
      }),
    );
  }

  async function started(userIntegrationId: string, minutesAgo: number) {
    await options.dataSource.query(
      `INSERT INTO user_integration_content_task
         (user_id, user_integration_id, integration_domain, task_type, status, created_at)
       VALUES ($1, $2, 'hello-world', 'start', 'completed', NOW() - ($3 * INTERVAL '1 minute'))`,
      [userId, userIntegrationId, minutesAgo],
    );
  }

  async function dueIds(): Promise<string[]> {
    const service = options.app.get(UserIntegrationService);
    return (await service.readManyPolling()).map((row) => row.id);
  }

  it('a new integration is due until its first sync starts', async () => {
    const fresh = await integration(null);
    expect(await dueIds()).toEqual([fresh.id]);

    // Its first start is running but hasn't saved anything yet
    await started(fresh.id, 0);
    expect(await dueIds()).toEqual([]);
  });

  it('a start older than the poll interval no longer holds it back', async () => {
    const fresh = await integration(null);
    await started(fresh.id, 16);
    expect(await dueIds()).toEqual([fresh.id]);
  });

  it('an overdue integration is due, unless a sync started this interval', async () => {
    const overdue = await integration(new Date(Date.now() - 20 * 60 * 1000));
    expect(await dueIds()).toEqual([overdue.id]);

    await started(overdue.id, 2);
    expect(await dueIds()).toEqual([]);
  });

  it('a recently synced integration is not due', async () => {
    await integration(new Date());
    expect(await dueIds()).toEqual([]);
  });
});
