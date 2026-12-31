import { BackendClient, BackendClientError, batchIds } from './backend-client';

// BackendClient (Epic Ur41rC5J, Phase 3 step 4): the worker's route to
// backend data over the internal worker API. global.fetch is mocked.

jest.mock('../../common/config/secrets', () => ({
  BACKEND_INTERNAL_URL: 'http://backend.test:8443/',
  HTTP_PORT: '8443',
  WORKER_API_TOKEN: 'worker-secret',
}));

type Route = (body: any) => { status?: number; json?: any };

function mockApi(routes: Record<string, Route>) {
  const calls: { path: string; body: any; headers: any }[] = [];
  global.fetch = jest.fn(async (url: string, init: any) => {
    const path = url.replace(
      'http://backend.test:8443/v1/internal/worker/',
      '',
    );
    const body = JSON.parse(init.body);
    calls.push({ path, body, headers: init.headers });
    const route = routes[path];
    const result = route ? route(body) : { status: 404 };
    const status = result.status ?? 200;
    return {
      ok: status < 300,
      status,
      json: async () => result.json,
      text: async () => JSON.stringify(result.json ?? 'not found'),
    } as any;
  }) as any;
  return calls;
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('BackendClient', () => {
  it('posts to the internal API with the worker token', async () => {
    const calls = mockApi({
      'content/exists': () => ({ json: { externalIds: ['a'] } }),
    });

    const found = await new BackendClient()
      .contentLookupFor('ui-1')
      .exists(['a', 'b']);

    expect(found).toEqual(new Set(['a']));
    expect(calls[0]).toEqual({
      path: 'content/exists',
      body: { userIntegrationId: 'ui-1', externalIds: ['a', 'b'] },
      headers: {
        'Content-Type': 'application/json',
        'x-canknowpy-worker-token': 'worker-secret',
      },
    });
  });

  it('batchIds keeps each batch under the byte budget and preserves order', () => {
    const ids = Array.from({ length: 100 }, (_, i) => `id-${i}`);
    const batches = batchIds(ids, 100);
    expect(batches.flat()).toEqual(ids);
    expect(batches.length).toBeGreaterThan(1);
    for (const batch of batches) {
      expect(JSON.stringify(batch).length).toBeLessThanOrEqual(101);
    }
    expect(batchIds([])).toEqual([]);
  });

  it('skips the call for an empty id list', async () => {
    const calls = mockApi({});
    const lookup = new BackendClient().contentLookupFor('ui-1');

    await expect(lookup.exists([])).resolves.toEqual(new Set());
    await expect(lookup.readStates([])).resolves.toEqual(new Map());
    expect(calls).toHaveLength(0);
  });

  it('readStates returns ContentState with Dates revived', async () => {
    mockApi({
      'content/states': () => ({
        json: {
          states: [
            {
              externalId: 'a',
              externalTimestamp: '2026-11-19T06:00:00.000Z',
              createdAt: '2026-11-18T06:00:00.000Z',
              content: { metadata: { itemEtag: 'e1' } },
              searchableText: 'hi',
            },
          ],
        },
      }),
    });

    const states = await new BackendClient()
      .contentLookupFor('ui-1')
      .readStates(['a']);

    const a = states.get('a')!;
    expect(a.externalTimestamp).toEqual(new Date('2026-11-19T06:00:00.000Z'));
    expect(a.createdAt).toEqual(new Date('2026-11-18T06:00:00.000Z'));
    expect(a.content).toEqual({ metadata: { itemEtag: 'e1' } });
  });

  it('knownExternalIdsByPrefix returns a Set', async () => {
    const calls = mockApi({
      'content/known-external-ids': () => ({
        json: { externalIds: ['jellyfin:1:1:2'] },
      }),
    });

    const ids = await new BackendClient()
      .contentLookupFor('ui-1')
      .knownExternalIdsByPrefix('jellyfin:');

    expect(ids).toEqual(new Set(['jellyfin:1:1:2']));
    expect(calls[0].body).toEqual({
      userIntegrationId: 'ui-1',
      prefix: 'jellyfin:',
    });
  });

  it('getIntegrationConfig and setSyncStatus', async () => {
    const calls = mockApi({
      'integration-config': () => ({ json: { config: { clientId: 'c' } } }),
      'sync-status': () => ({ json: { ok: true } }),
    });
    const client = new BackendClient();

    await expect(
      client.getIntegrationConfig('ui-1', 'u-1', 'gmail'),
    ).resolves.toEqual({
      clientId: 'c',
    });
    await client.setSyncStatus('ui-1', 'reauth_required');

    expect(calls.map((c) => [c.path, c.body])).toEqual([
      [
        'integration-config',
        {
          userIntegrationId: 'ui-1',
          userId: 'u-1',
          integrationDomain: 'gmail',
        },
      ],
      [
        'sync-status',
        { userIntegrationId: 'ui-1', syncStatus: 'reauth_required' },
      ],
    ]);
  });

  it('throws a BackendClientError on a non-2xx response', async () => {
    mockApi({ 'content/exists': () => ({ status: 403, json: {} }) });

    await expect(
      new BackendClient().contentLookupFor('ui-1').exists(['a']),
    ).rejects.toThrow(BackendClientError);
  });

  describe('credentialService.getOAuthCredentials', () => {
    it('acquires the lock, refreshes locally, saves via complete', async () => {
      const calls = mockApi({
        'oauth/acquire': () => ({
          json: { acquired: true, lockValue: 'L1', credentials: { rt: 'r' } },
        }),
        'oauth/complete': () => ({ json: { saved: true } }),
      });
      const refresh = jest.fn().mockResolvedValue({ rt: 'r', at: 'new' });

      const result =
        await new BackendClient().credentialService.getOAuthCredentials(
          'ui-1',
          refresh,
        );

      expect(refresh).toHaveBeenCalledWith({ rt: 'r' });
      expect(result).toEqual({ rt: 'r', at: 'new' });
      expect(calls.map((c) => c.path)).toEqual([
        'oauth/acquire',
        'oauth/complete',
      ]);
      expect(calls[1].body).toEqual({
        userIntegrationId: 'ui-1',
        lockValue: 'L1',
        credentials: { rt: 'r', at: 'new' },
      });
    });

    it('releases the lock and rethrows when the refresh fails', async () => {
      const calls = mockApi({
        'oauth/acquire': () => ({
          json: { acquired: true, lockValue: 'L1', credentials: {} },
        }),
        'oauth/release': () => ({ json: { ok: true } }),
      });

      await expect(
        new BackendClient().credentialService.getOAuthCredentials(
          'ui-1',
          jest.fn().mockRejectedValue(new Error('invalid_grant')),
        ),
      ).rejects.toThrow('invalid_grant');
      expect(calls.map((c) => c.path)).toEqual([
        'oauth/acquire',
        'oauth/release',
      ]);
    });

    it('waits for another refresh and returns its credentials', async () => {
      jest.useFakeTimers();
      let polls = 0;
      mockApi({
        'oauth/acquire': () => ({ json: { acquired: false } }),
        'oauth/status': () =>
          ++polls < 3
            ? { json: { locked: true } }
            : { json: { locked: false, credentials: { at: 'fresh' } } },
      });
      const refresh = jest.fn();

      const promise = new BackendClient().credentialService.getOAuthCredentials(
        'ui-1',
        refresh,
      );
      await jest.advanceTimersByTimeAsync(2000);

      await expect(promise).resolves.toEqual({ at: 'fresh' });
      expect(refresh).not.toHaveBeenCalled();
      expect(polls).toBe(3);
    });
  });
});
