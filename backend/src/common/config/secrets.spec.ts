// PURPOSE and the single-container worker token (Epic Ur41rC5J, Phase 4).
// secrets.ts reads the environment once at import, so each case loads a
// fresh copy.

function load(env: Record<string, string | undefined>) {
  const saved = { ...process.env };
  delete process.env.CANKNOWPY_SECRETS;
  delete process.env.PURPOSE;
  delete process.env.WORKER_API_TOKEN;
  Object.assign(process.env, env);
  try {
    let loaded: any;
    jest.isolateModules(() => {
      loaded = jest.requireActual('./secrets');
    });
    return loaded;
  } finally {
    process.env = saved;
  }
}

describe('secrets: PURPOSE', () => {
  it('defaults to all-in-one ("") and generates a worker token for localhost', () => {
    const secrets = load({});
    expect(secrets.PURPOSE).toBe('');
    expect(secrets.WORKER_API_TOKEN).toMatch(/^[0-9a-f]{64}$/);
  });

  it('a generated token is new on every boot', () => {
    expect(load({}).WORKER_API_TOKEN).not.toBe(load({}).WORKER_API_TOKEN);
  });

  it('keeps a configured token in all-in-one mode', () => {
    expect(load({ WORKER_API_TOKEN: 'set' }).WORKER_API_TOKEN).toBe('set');
  });

  it.each(['api', 'integration', ' API '])(
    'accepts %p and never invents a token for split containers',
    (purpose) => {
      const secrets = load({ PURPOSE: purpose });
      expect(secrets.PURPOSE).toBe(purpose.trim().toLowerCase());
      // Split containers must share a configured token; unset stays unset so
      // the API refuses every call instead of silently mismatching.
      expect(secrets.WORKER_API_TOKEN).toBe('');
    },
  );

  it('rejects an unknown purpose at startup', () => {
    expect(() => load({ PURPOSE: 'worker' })).toThrow(/Invalid PURPOSE/);
  });
});
