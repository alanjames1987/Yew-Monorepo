// Shared by the add-on status checks (agent, crawler): is an optional
// service answering? The config pages ask on every visit and the answer
// only changes when someone starts or stops a container, so results are
// cached briefly to keep from probing on every page load.

const PROBE_TIMEOUT_MS = 2_000;
const CACHE_MS = 30_000;

const cache = new Map<string, { at: number; ok: boolean }>();

// True when GET `url` answers with a 2xx within the timeout. `key` names
// the cache entry, so a URL carrying a token never becomes a map key.
export async function probeService(key: string, url: string): Promise<boolean> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return hit.ok;
  }

  let ok = false;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    ok = response.ok;
  } catch {
    ok = false;
  }

  cache.set(key, { at: Date.now(), ok });
  return ok;
}

// Tests only.
export function resetServiceProbeCache(): void {
  cache.clear();
}
