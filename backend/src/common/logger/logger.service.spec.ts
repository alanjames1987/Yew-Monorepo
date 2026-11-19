import { Logger as NestLogger } from '@nestjs/common';

import { ContextService } from '../context/context.service';
import { CustomLoggerService } from './logger.service';

jest.mock('../config/secrets', () => ({
  ...jest.requireActual('../config/secrets'),
  LOGGING_ENABLED: true,
}));

// Every log line inside a background job carries its jobId, even when the
// caller (e.g. an integration plugin) never adds the logging context itself
// - so any data flow can be traced from the logs (Epic Ur41rC5J, Phase 3).
describe('CustomLoggerService ambient context', () => {
  let printed: string[];

  beforeEach(() => {
    printed = [];
    jest
      .spyOn(NestLogger.prototype, 'log')
      .mockImplementation((message: any) => {
        printed.push(String(message));
      });
    jest
      .spyOn(CustomLoggerService.prototype as any, 'sendToLoki')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('stamps the current jobId and requestId onto a line that did not ask for them', async () => {
    const logger = new CustomLoggerService();

    await ContextService.runBackgroundJob(
      { jobId: 'crawler-ui-1-crawlPage-abc', runId: 'hatchet-run-1' },
      async () => {
        logger.logWithContext('Crawl page started', {
          module: 'CrawlerIntegration',
        });
      },
    );

    expect(printed[0]).toContain('jobId: crawler-ui-1-crawlPage-abc');
    expect(printed[0]).toContain('requestId: hatchet-run-1');
  });

  it('lets an explicitly passed field win over the ambient one', async () => {
    const logger = new CustomLoggerService();

    await ContextService.runBackgroundJob({ jobId: 'ambient' }, async () => {
      logger.logWithContext('x', { module: 'M', jobId: 'explicit' } as any);
    });

    expect(printed[0]).toContain('jobId: explicit');
    expect(printed[0]).not.toContain('jobId: ambient');
  });

  it('adds nothing outside any context', () => {
    const logger = new CustomLoggerService();

    logger.logWithContext('plain', { module: 'M' });

    expect(printed[0]).toBe('plain');
  });
});
