const mockSecrets = { AGENT_SERVICE_URL: 'http://yew-agent:8600' };
jest.mock('../../common/config/secrets', () => mockSecrets);

import { readAgentServiceStatus } from './agent-service-status';
import { resetServiceProbeCache } from '../../common/service-status/service-probe';

describe('readAgentServiceStatus', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    mockSecrets.AGENT_SERVICE_URL = 'http://yew-agent:8600';
    resetServiceProbeCache();
    fetchMock.mockReset();
    global.fetch = fetchMock as any;
  });

  it('reports not configured, without probing, when AGENT_SERVICE_URL is unset', async () => {
    mockSecrets.AGENT_SERVICE_URL = '';

    await expect(readAgentServiceStatus()).resolves.toEqual({
      configured: false,
      reachable: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports reachable when the agent's /health answers", async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await expect(readAgentServiceStatus()).resolves.toEqual({
      configured: true,
      reachable: true,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://yew-agent:8600/health',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('reports unreachable when the agent is down', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(readAgentServiceStatus()).resolves.toEqual({
      configured: true,
      reachable: false,
    });
  });

  it('reports unreachable when /health returns an error status', async () => {
    fetchMock.mockResolvedValue({ ok: false });

    await expect(readAgentServiceStatus()).resolves.toEqual({
      configured: true,
      reachable: false,
    });
  });

  it('caches the answer instead of probing on every call', async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await readAgentServiceStatus();
    await readAgentServiceStatus();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
