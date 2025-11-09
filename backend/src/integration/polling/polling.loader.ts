import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { BaseIntegration } from '../_base/main';
import { pollingLogs } from './polling.log';
import { IntegrationNotFoundError } from './polling.error';

@Injectable()
export class PollingLoader {
  private integrations = new Map<string, any>();

  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {
    this.loadAllIntegrations();
  }

  private loadAllIntegrations() {
    const context = {
      module: 'PollingLoader',
      method: 'loadAllIntegrations',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      pollingLogs.integrationsLoadingStarting,
      context,
    );

    try {
      // Load hello-world integration
      const helloWorld = require('../hello-world/src/main');
      this.integrations.set(
        'hello-world',
        helloWorld.integration().Integration,
      );

      // Load gmail integration
      const gmail = require('../gmail/src/main');
      this.integrations.set('gmail', gmail.integration().Integration);

      // Add more integrations here as they are created

      const domains = Array.from(this.integrations.keys()).join(', ');
      this.logger.logWithContext(
        pollingLogs.integrationsLoadingComplete.replace({
          count: this.integrations.size,
          domains,
        }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.unexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  loadIntegration(domain: string): typeof BaseIntegration {
    const context = {
      module: 'PollingLoader',
      method: 'loadIntegration',
      ...this.contextService.getLoggingContext(),
      domain,
    };

    this.logger.logWithContext(
      pollingLogs.integrationLoadStarting.replace({ domain }),
      context,
    );

    const Integration = this.integrations.get(domain);

    if (!Integration) {
      this.logger.errorWithContext(
        pollingLogs.integrationNotFound.replace({ domain }),
        '',
        context,
      );
      throw new IntegrationNotFoundError(domain);
    }

    this.logger.logWithContext(
      pollingLogs.integrationLoadComplete.replace({ domain }),
      context,
    );

    return Integration;
  }

  getManifest(domain: string): any {
    const manifestPath = `../integration/${domain}/manifest.json`;
    return require(manifestPath);
  }
}
