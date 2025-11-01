import { join } from 'path';
import { readdirSync, statSync, existsSync } from 'fs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';
import { ContextService } from '../context/context.service';
import { integrationLoaderLogs } from './integration-loader.log';

export interface Integration {
  name: string;
  version: string;
  register(application: any): void;
}

export type IntegrationLoaderMap = Record<string, Integration>;

/**
 * IntegrationLoaderService
 *
 * Dynamically loads and registers integration integrations from the `/src/integration` directory.
 * Each integration must export a `integration` object implementing the `Integration` interface.
 *
 * Works seamlessly with CustomLoggerService and CustomTracingService for observability.
 */
@Injectable()
export class IntegrationLoaderService implements OnModuleInit {
  private readonly integrations: IntegrationLoaderMap = {};

  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracing: CustomTracingService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Lifecycle hook: automatically called when the module initializes.
   */
  async onModuleInit(): Promise<void> {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'onModuleInit',
      ...this.contextService.getLoggingContext(),
    };

    await this.tracing.traceAsync(
      'IntegrationLoaderService.loadIntegrations',
      async () => {
        this.logger.logWithContext(
          integrationLoaderLogs.serviceInitializing,
          context,
        );
        const loaded = await this.loadIntegrations();
        const count = Object.keys(loaded).length;
        this.logger.logWithContext(integrationLoaderLogs.serviceInitialized, {
          ...context,
          count,
        });
        Object.assign(this.integrations, loaded);
      },
    );
  }

  /**
   * Scans and loads all integrations from the integration directory.
   */
  private async loadIntegrations(): Promise<IntegrationLoaderMap> {
    // Resolve integration directory relative to this file
    // Works both in src/ (dev) and dist/ (prod)
    const integrationsDir = join(__dirname, '../..', 'integration');

console.log(integrationsDir)

    const result: IntegrationLoaderMap = {};

    const context = {
      module: IntegrationLoaderService.name,
      method: 'loadIntegrations',
      ...this.contextService.getLoggingContext(),
    };

    if (!existsSync(integrationsDir)) {
      this.logger.warnWithContext(
        integrationLoaderLogs.integrationDirectoryNotFound,
        { ...context, integrationsDir },
      );
      return result;
    }

    for (const directory of readdirSync(integrationsDir)) {
      const integrationRoot = join(integrationsDir, directory);

      if (!statSync(integrationRoot).isDirectory()) {
        continue;
      }

      if (directory === '_base') {
        continue;
      }

      const entry = join(integrationRoot, 'dist', 'main.js');

      if (!entry) {
        this.logger.warnWithContext(
          integrationLoaderLogs.integrationBuildNotFound,
          { ...context, directory },
        );
        continue;
      }

      await this.tracing.traceAsync(
        `IntegrationLoaderService.load:${directory}`,
        async (span) => {
          try {
            const module = require(require.resolve(entry, {
              paths: [integrationRoot],
            }));

            const integration: Integration | undefined = module.integration;

            if (!integration) {
              this.logger.warnWithContext(
                integrationLoaderLogs.integrationMissingExport,
                { ...context, directory },
              );
              return;
            }

            result[integration.name || directory] = integration;

            this.logger.logWithContext(
              integrationLoaderLogs.integrationLoadedSuccessfully,
              { ...context, integrationName: integration.name, directory },
            );

            span.setAttributes({
              integration: integration.name,
              version: integration.version ?? 'unknown',
            });
          } catch (error) {
            this.logger.errorWithContext(
              integrationLoaderLogs.integrationLoadFailed,
              (error as Error).stack ?? '',
              { ...context, directory },
            );
            this.tracing.recordException(error as Error);
          }
        },
      );
    }

    return result;
  }

  /**
   * Returns all loaded integrations.
   */
  getAll(): IntegrationLoaderMap {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'getAll',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      integrationLoaderLogs.getAllIntegrationsRetrieving,
      context,
    );
    return this.integrations;
  }

  /**
   * Returns a single integration by name.
   */
  get(name: string): Integration | undefined {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'get',
      ...this.contextService.getLoggingContext(),
      integrationName: name,
    };

    const integration = this.integrations[name];

    if (!integration) {
      this.logger.warnWithContext(
        integrationLoaderLogs.getIntegrationNotFound,
        context,
      );
    }

    return integration;
  }

  /**
   * Registers all loaded integrations with the given NestJS application.
   */
  async registerAll(application: any): Promise<void> {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'registerAll',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      integrationLoaderLogs.registerAllIntegrationsStarting,
      context,
    );

    await this.tracing.traceAsync(
      'IntegrationLoaderService.registerAll',
      async (span) => {
        for (const integration of Object.values(this.integrations)) {
          try {
            integration.register(application);

            this.logger.logWithContext(
              integrationLoaderLogs.registerAllIntegrationRegistered,
              { ...context, integrationName: integration.name },
            );

            span.addEvent(`Registered integration: ${integration.name}`);
          } catch (error) {
            this.logger.errorWithContext(
              integrationLoaderLogs.registerAllIntegrationFailed,
              (error as Error).stack ?? '',
              { ...context, integrationName: integration.name },
            );

            this.tracing.recordException(error as Error);
          }
        }
      },
    );
  }

  /**
   * Registers a single integration by name.
   */
  async registerOne(name: string, application: any): Promise<void> {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'registerOne',
      ...this.contextService.getLoggingContext(),
      integrationName: name,
    };

    const integration = this.get(name);

    if (!integration) {
      this.logger.warnWithContext(
        integrationLoaderLogs.registerOneIntegrationNotFound,
        context,
      );
      return;
    }

    await this.tracing.traceAsync(
      `IntegrationLoaderService.register:${name}`,
      async () => {
        try {
          integration.register(application);

          this.logger.logWithContext(
            integrationLoaderLogs.registerOneIntegrationRegistered,
            { ...context, integrationName: integration.name },
          );
        } catch (error) {
          this.logger.errorWithContext(
            integrationLoaderLogs.registerOneIntegrationFailed,
            (error as Error).stack ?? '',
            { ...context, integrationName: integration.name },
          );
        }
      },
    );
  }
}
