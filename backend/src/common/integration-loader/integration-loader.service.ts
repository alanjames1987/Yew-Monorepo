import { join } from 'path';
import { readdirSync, statSync, existsSync } from 'fs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';
import { ContextService } from '../context/context.service';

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
          'Initializing IntegrationLoaderService...',
          context,
        );
        const loaded = await this.loadIntegrations();
        const count = Object.keys(loaded).length;
        this.logger.logWithContext(`Loaded ${count} integrations.`, context);
        Object.assign(this.integrations, loaded);
      },
    );
  }

  /**
   * Scans and loads all integrations from the integration directory.
   */
  private async loadIntegrations(): Promise<IntegrationLoaderMap> {
    const integrationsDir = join(process.cwd(), 'src', 'integration');

    const result: IntegrationLoaderMap = {};

    const context = {
      module: IntegrationLoaderService.name,
      method: 'loadIntegrations',
      ...this.contextService.getLoggingContext(),
    };

    for (const directory of readdirSync(integrationsDir)) {
      const integrationRoot = join(integrationsDir, directory);

      if (!statSync(integrationRoot).isDirectory()) {
        continue;
      }

      if (directory === '_base') {
        continue;
      }

      const entry = join(integrationRoot, 'dist', 'main.js');
      if (!existsSync(entry)) {
        this.logger.warnWithContext(
          `No build found for ${directory} — did you run pnpm -r build?`,
          context,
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

            console.log(module)

            const integration: Integration | undefined = module.integration;

            if (!integration) {
              this.logger.warnWithContext(
                `Integration ${directory} missing 'integration' export.`,
                context,
              );
              return;
            }

            result[integration.name || directory] = integration;

            this.logger.logWithContext(
              `Loaded integration: ${integration.name}`,
              context,
            );

            span.setAttributes({
              integration: integration.name,
              version: integration.version ?? 'unknown',
            });

          } catch (error) {
            this.logger.errorWithContext(
              `Failed to load integration ${directory}`,
              (error as Error).stack ?? '',
              context,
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

    this.logger.logWithContext('Getting all integrations', context);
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
      this.logger.warnWithContext(`Integration "${name}" not found.`, context);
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

    this.logger.logWithContext('Registering all integrations...', context);

    await this.tracing.traceAsync(
      'IntegrationLoaderService.registerAll',
      async (span) => {
        for (const integration of Object.values(this.integrations)) {

          try {
            integration.register(application);

            this.logger.logWithContext(
              `Registered integration: ${integration.name}`,
              context,
            );

            span.addEvent(`Registered integration: ${integration.name}`);

          } catch (error) {

            this.logger.errorWithContext(
              `Failed to register integration ${integration.name}`,
              (error as Error).stack ?? '',
              context,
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
        `Cannot register integration "${name}" — not found.`,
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
            `Registered integration: ${integration.name}`,
            context,
          );

        } catch (error) {
          this.logger.errorWithContext(
            `Failed to register integration ${integration.name}`,
            (error as Error).stack ?? '',
            context,
          );
        }
      },
    );
  }
}
