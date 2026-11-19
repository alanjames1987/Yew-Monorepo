import { Test } from '@nestjs/testing';

// The integration worker's boundary (Epic Ur41rC5J, Phase 4): booted on its
// own (PURPOSE=integration) it must not load - let alone connect to -
// Postgres, OpenSearch or Redis. Every client library for them throws if
// anything in the worker's import graph so much as requires it, so a new
// import that reaches for a database fails here, not in production.

// A function declaration (hoisted, with the jest.mock calls) - jest.mock
// factories run before any const below is initialised.
function mockForbidden(name: string) {
  return () => {
    throw new Error(
      `IntegrationWorkerModule must not load ${name} - reach backend data through BackendClient (internal worker API) instead`,
    );
  };
}
jest.mock('typeorm', mockForbidden('typeorm'));
jest.mock('@nestjs/typeorm', mockForbidden('@nestjs/typeorm'));
jest.mock('pg', mockForbidden('pg'));
jest.mock(
  '@opensearch-project/opensearch',
  mockForbidden('@opensearch-project/opensearch'),
);
jest.mock('ioredis', mockForbidden('ioredis'));
jest.mock('connect-redis', mockForbidden('connect-redis'));
jest.mock('express-session', mockForbidden('express-session'));

// No Hatchet engine in unit tests.
const worker = {
  start: jest.fn().mockReturnValue(new Promise(() => undefined)),
  stop: jest.fn().mockResolvedValue(undefined),
};
const hatchet = {
  task: jest.fn((opts: any) => ({ ...opts })),
  worker: jest.fn().mockResolvedValue(worker),
};
jest.mock('@hatchet-dev/typescript-sdk/v1', () => {
  const actual = jest.requireActual('@hatchet-dev/typescript-sdk/v1');
  return { ...actual, HatchetClient: { init: jest.fn(() => hatchet) } };
});

describe('IntegrationWorkerModule', () => {
  it('boots with no database, OpenSearch or Redis, and starts the task worker', async () => {
    // Required here, after the mocks, so the whole worker import graph is
    // loaded under them.
    const { IntegrationWorkerModule } = await import(
      './integration-worker.module'
    );
    const { PollingProcessor } = await import('./polling.processor');

    const moduleRef = await Test.createTestingModule({
      imports: [IntegrationWorkerModule],
    }).compile();
    const app = moduleRef.createNestApplication({ logger: false });
    await app.init();

    expect(app.get(PollingProcessor)).toBeDefined();
    expect(hatchet.worker).toHaveBeenCalledWith(
      'yew-task-runner',
      expect.objectContaining({
        workflows: [expect.objectContaining({ name: 'run-integration-task' })],
      }),
    );

    await app.close();
    expect(worker.stop).toHaveBeenCalled();
  });

  it('the guard bites: the API-side PollingModule cannot load under it', async () => {
    await expect(import('./polling.module')).rejects.toThrow(/must not load/);
  });
});
