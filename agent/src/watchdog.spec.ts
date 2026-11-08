import { Watchdog } from './watchdog';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('Watchdog', () => {
  it('does not stall a unit of work that completes before the timeout', async () => {
    const watchdog = new Watchdog(200);
    const result = await watchdog.race(Promise.resolve('ok'));
    expect(result).toBe('ok');
    expect(watchdog.didStall).toBe(false);
    watchdog.dispose();
  });

  it('stalls a unit of work that never resolves within the timeout', async () => {
    const watchdog = new Watchdog(50);
    const neverResolves = new Promise(() => undefined);

    await expect(watchdog.race(neverResolves)).rejects.toThrow(/stalled/);
    expect(watchdog.didStall).toBe(true);
    watchdog.dispose();
  });

  it('reset() pushes the deadline back out - a run that keeps making progress is never killed', async () => {
    const watchdog = new Watchdog(60);

    // Three "steps," each under the timeout, each resetting the
    // deadline - total elapsed time across all three comfortably
    // exceeds a single window, but none of them individually stalls.
    for (let i = 0; i < 3; i++) {
      await watchdog.race(delay(40));
      watchdog.reset();
    }

    expect(watchdog.didStall).toBe(false);
    watchdog.dispose();
  });

  it('once stalled, stays stalled - reset() after a stall is a no-op', async () => {
    const watchdog = new Watchdog(30);
    const neverResolves = new Promise(() => undefined);

    await expect(watchdog.race(neverResolves)).rejects.toThrow();
    expect(watchdog.didStall).toBe(true);

    watchdog.reset();
    expect(watchdog.didStall).toBe(true);
    watchdog.dispose();
  });
});
