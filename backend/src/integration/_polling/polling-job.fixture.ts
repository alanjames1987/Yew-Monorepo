import type { PollingJobData } from './polling-job';

/**
 * Test-only: a complete PollingJobData with the given fields replaced. Pass
 * a field as undefined to test job data that arrived without it.
 */
export function pollingJobData(
  overrides: Partial<PollingJobData> = {},
): PollingJobData {
  return {
    userIntegrationId: 'ui-1',
    userId: 'user-1',
    integrationDomain: 'crawler',
    credentials: {},
    config: {},
    syncState: {},
    pollIntervalMinutes: 15,
    task: { type: 'start', payload: {} },
    currentPriority: 1,
    retryCount: 0,
    ...overrides,
  };
}
