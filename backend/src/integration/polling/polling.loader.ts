import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';
import { CredentialService } from '../../common/credential/credential.service';

import { BaseIntegration } from '../_base/main';
import { pollingLogs } from './polling.log';
import { IntegrationNotFoundError } from './polling.error';

@Injectable()
export class PollingLoader {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly integrationLoader: IntegrationLoaderService,
    private readonly credentialService: CredentialService,
  ) {}

  loadIntegrationInstance(
    domain: string,
    credentials: any,
    contentExists?: any,
    userIntegrationId?: string,
    contentStateReader?: any,
  ): BaseIntegration {
    const context = {
      module: 'PollingLoader',
      method: 'loadIntegrationInstance',
      ...this.contextService.getLoggingContext(),
      domain,
    };

    const instance = this.integrationLoader.getInstance(
      domain,
      credentials,
      contentExists,
      this.credentialService,
      userIntegrationId,
      this.logger, // Pass logger to integration instance
      contentStateReader,
    );

    if (!instance) {
      this.logger.errorWithContext(
        pollingLogs.integrationNotFound.replace({ domain }),
        '',
        context,
      );
      throw new IntegrationNotFoundError(domain);
    }

    return instance;
  }

  getManifest(domain: string): any {
    const loadedIntegration = this.integrationLoader.get(domain);

    if (!loadedIntegration) {
      throw new IntegrationNotFoundError(domain);
    }

    return loadedIntegration.manifest;
  }
}
