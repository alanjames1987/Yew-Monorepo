import * as privateEnv from '$app/env/private';

// Settings declared in src/env.ts, looked up by name.
const env = privateEnv as unknown as Record<string, string | undefined>;

// Per-visitor limits, kept in memory - enough for the single answers
// container. The Canknowpy backend only ever sees this server (one API key), so it
// can't tell visitors apart; limiting has to happen here.

interface Limit {
  max: number;
  windowMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function envInt(name: string, fallback: number): number {
  const value = Number(env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

// Searches are cheap. Summaries and agent answers call a model, so they get
// tighter limits, and the agent - several model calls per answer - also
// gets a cap across all visitors.
export const limits = {
  results: (): Limit => ({
    max: envInt('RATE_LIMIT_SEARCHES_PER_MINUTE', 20),
    windowMs: MINUTE,
  }),
  rag: (): Limit => ({
    max: envInt('RATE_LIMIT_SUMMARIES_PER_HOUR', 30),
    windowMs: HOUR,
  }),
  agent: (): Limit => ({
    max: envInt('RATE_LIMIT_AGENT_PER_HOUR', 5),
    windowMs: HOUR,
  }),
  agentDaily: (): Limit => ({
    max: envInt('AGENT_DAILY_CAP', 200),
    windowMs: DAY,
  }),
};

const hits = new Map<string, number[]>();

// True when the request is allowed (and counts it), false when over the limit.
export function allow(key: string, limit: Limit): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < limit.windowMs);
  if (recent.length >= limit.max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

// Drop keys with no recent hits, so the map can't grow without bound.
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [key, times] of hits) {
    if (times.every((t) => now - t > DAY)) hits.delete(key);
  }
}, HOUR);
// Node's timers have unref(); don't let this one keep the process alive.
(sweep as unknown as { unref?: () => void }).unref?.();
