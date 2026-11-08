// Self-resetting stall detector. Not a flat deadline on the whole run -
// the agent is the only thing that knows whether it's actually making
// progress, so it owns this itself. reset() on every loop iteration and
// every status emission pushes the deadline back out; a genuinely long
// but progressing run is never killed by this. Only a stalled single
// step (a hung LLM call, a hung MCP round-trip) trips it.
//
// Combined with AgentConfig.maxSteps (a hard ceiling enforced by the
// loop, never left to the model), this fully bounds worst-case run time:
// maxSteps x watchdogTimeoutMs. See Trello card uiO3yWuw for the full
// design history.
export class Watchdog {
  private timer: NodeJS.Timeout | null = null;
  private readonly controller = new AbortController();
  private stalled = false;

  constructor(private readonly timeoutMs: number) {
    this.arm();
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get didStall(): boolean {
    return this.stalled;
  }

  reset(): void {
    if (this.stalled) return;
    if (this.timer) clearTimeout(this.timer);
    this.arm();
  }

  private arm(): void {
    this.timer = setTimeout(() => {
      this.stalled = true;
      this.controller.abort();
    }, this.timeoutMs);
  }

  // Races a unit of work against the stall deadline. If the watchdog
  // fires first, this rejects - the caller checks `didStall` afterward
  // to tell "the agent actually broke" apart from "it stopped making
  // progress." Racing (rather than relying solely on passing `signal`
  // into the work itself) guarantees the loop moves on promptly even if
  // the underlying call doesn't respect AbortSignal.
  race<T>(work: Promise<T>): Promise<T> {
    return Promise.race([
      work,
      new Promise<T>((_, reject) => {
        this.signal.addEventListener("abort", () =>
          reject(new Error("watchdog stalled: no progress within timeout")),
        );
      }),
    ]);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
  }
}
