import { CredentialService } from './credential.service';

// CredentialService refresh-lock steps used by the internal worker API
// (Epic Ur41rC5J, Phase 3 step 4). The lock is replaced with a tiny in-memory
// one; the real one is covered by test/postgres-state.e2e-spec.ts.

const store = new Map<string, string>();
const lock = {
  acquireOne: jest.fn(async (id: string, value: string) => {
    if (store.has(id)) return false;
    store.set(id, value);
    return true;
  }),
  readOwner: jest.fn(async (id: string) => store.get(id) ?? null),
  releaseOne: jest.fn(async (id: string, value: string) => {
    if (store.get(id) === value) store.delete(id);
  }),
};

function build() {
  const userIntegrationService = {
    readOnePolling: jest.fn().mockResolvedValue({ credentials: { rt: 'r' } }),
    updateOne: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CredentialService(
    { logWithContext: jest.fn(), warnWithContext: jest.fn() } as any,
    { getLoggingContext: () => ({}) } as any,
    userIntegrationService as any,
    lock as any,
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
      caller: expect.objectContaining({ kind: 'system' }),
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
