import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';

import { BaseIntegration } from '../_base/main';
import { pollingLogs } from './polling.log';
import { IntegrationNotFoundError } from './polling.error';

@Injectable()
export class PollingLoader {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly integrationLoader: IntegrationLoaderService,
  ) {}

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

    // Use the IntegrationLoaderService to get the integration
    const loadedIntegration = this.integrationLoader.get(domain);

    if (!loadedIntegration) {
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

    return loadedIntegration.Integration;
  }

  getManifest(domain: string): any {
    const loadedIntegration = this.integrationLoader.get(domain);

    if (!loadedIntegration) {
      throw new IntegrationNotFoundError(domain);
    }

    return loadedIntegration.manifest;
  }
}
