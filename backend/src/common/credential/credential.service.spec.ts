import { CredentialService } from './credential.service';

// CredentialService refresh-lock steps used by the internal worker API
// (Epic Ur41rC5J, Phase 3 step 4). ioredis is mocked with a tiny in-memory
// store that honours SET NX and the owner-checked release.

const store = new Map<string, string>();
jest.mock('ioredis', () => ({
  Redis: jest.fn().mockImplementation(() => ({
    set: jest.fn(async (key: string, value: string, ..._args: any[]) => {
      if (store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    }),
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    exists: jest.fn(async (key: string) => (store.has(key) ? 1 : 0)),
    eval: jest.fn(
      async (_script: string, _n: number, key: string, value: string) => {
        if (store.get(key) === value) {
          store.delete(key);
          return 1;
        }
        return 0;
      },
    ),
  })),
}));

function build() {
  const userIntegrationService = {
    readOnePolling: jest.fn().mockResolvedValue({ credentials: { rt: 'r' } }),
    updateOne: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CredentialService(
    { logWithContext: jest.fn(), warnWithContext: jest.fn() } as any,
    { getLoggingContext: () => ({}) } as any,
    userIntegrationService as any,
    'redis://test',
  );
  return { service, userIntegrationService };
}

beforeEach(() => store.clear());

describe('CredentialService refresh-lock steps', () => {
  it('acquire returns a lock value and the current credentials; a second acquire is refused', async () => {
    const { service } = build();

    const lock = await service.tryAcquireRefreshLock('ui-1');
    expect(lock).toEqual({
      lockValue: expect.any(String),
      credentials: { rt: 'r' },
    });
    await expect(service.tryAcquireRefreshLock('ui-1')).resolves.toBeNull();
    await expect(service.isRefreshLocked('ui-1')).resolves.toBe(true);
  });

  it('complete saves the credentials and releases the lock when still the owner', async () => {
    const { service, userIntegrationService } = build();
    const lock = (await service.tryAcquireRefreshLock('ui-1'))!;

    await expect(
      service.completeRefresh('ui-1', lock.lockValue, { at: 'new' }),
    ).resolves.toBe(true);

    expect(userIntegrationService.updateOne).toHaveBeenCalledWith({
      id: 'ui-1',
      credentials: { at: 'new' },
    });
    await expect(service.isRefreshLocked('ui-1')).resolves.toBe(false);
  });

  it('complete discards the result when the lock is no longer held', async () => {
    const { service, userIntegrationService } = build();
    await service.tryAcquireRefreshLock('ui-1');

    await expect(
      service.completeRefresh('ui-1', 'someone-else', { at: 'new' }),
    ).resolves.toBe(false);
    expect(userIntegrationService.updateOne).not.toHaveBeenCalled();
    await expect(service.isRefreshLocked('ui-1')).resolves.toBe(true);
  });

  it('release frees the lock only for its owner', async () => {
    const { service } = build();
    const lock = (await service.tryAcquireRefreshLock('ui-1'))!;

    await service.releaseRefreshLock('ui-1', 'not-the-owner');
    await expect(service.isRefreshLocked('ui-1')).resolves.toBe(true);
    await service.releaseRefreshLock('ui-1', lock.lockValue);
    await expect(service.isRefreshLocked('ui-1')).resolves.toBe(false);
  });
});
