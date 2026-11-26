import { AGENT_SERVICE_URL } from '../../common/config/secrets';

// Whether the optional agent add-on is installed and answering, so the
// agent config page can tell a homelab user to set it up instead of
// letting them save configs that can never run. Two separate questions:
// - configured: the backend has AGENT_SERVICE_URL (set by the agent add-on's
//   compose file). Without it every agent search fails.
// - reachable: the agent's own GET /health answers. Catches the agent
//   container being down while the URL is still set.
export interface AgentServiceStatus {
  configured: boolean;
  reachable: boolean;
}

const HEALTH_TIMEOUT_MS = 2_000;

// The page asks on every visit, and the answer only changes when someone
// starts or stops a container, so a short cache keeps this from probing the
// agent on every page load.
const CACHE_MS = 30_000;

let cached: { at: number; status: AgentServiceStatus } | null = null;

export async function readAgentServiceStatus(): Promise<AgentServiceStatus> {
  if (!AGENT_SERVICE_URL) {
    return { configured: false, reachable: false };
  }

  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.status;
  }

  let reachable = false;
  try {
    const response = await fetch(`${AGENT_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    reachable = response.ok;
  } catch {
    reachable = false;
  }

  const status = { configured: true, reachable };
  cached = { at: Date.now(), status };
  return status;
}

// Tests only.
export function resetAgentServiceStatusCache(): void {
  cached = null;
}
