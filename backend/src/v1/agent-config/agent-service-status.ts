import { AGENT_SERVICE_URL } from '../../common/config/secrets';
import { probeService } from '../../common/service-status/service-probe';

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

export async function readAgentServiceStatus(): Promise<AgentServiceStatus> {
  if (!AGENT_SERVICE_URL) {
    return { configured: false, reachable: false };
  }

  const reachable = await probeService('agent', `${AGENT_SERVICE_URL}/health`);
  return { configured: true, reachable };
}
