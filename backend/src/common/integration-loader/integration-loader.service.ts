import { join } from 'path';
import { readdirSync, statSync, existsSync } from 'fs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';

export interface Integration {
  name: string;
  version: string;
  register(app: any): void;
}

export type IntegrationLoaderMap = Record<string, Integration>;

/**
 * IntegrationLoaderService
 *
 * Dynamically loads and registers integration plugins from the `/src/integration` directory.
 * Each integration must export a `plugin` object implementing the `Integration` interface.
 *
 * Works seamlessly with CustomLoggerService and CustomTracingService for observability.
 */
@Injectable()
export class IntegrationLoaderService implements OnModuleInit {
  private readonly integrations: IntegrationLoaderMap = {};

  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracing: CustomTracingService,
  ) {}

  /**
   * Lifecycle hook: automatically called when the module initializes.
   */
  async onModuleInit(): Promise<void> {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'onModuleInit',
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
    };

    for (const dir of readdirSync(integrationsDir)) {
      const integrationRoot = join(integrationsDir, dir);

      if (!statSync(integrationRoot).isDirectory()) continue;
      if (dir === '_base') continue;

      const entry = join(integrationRoot, 'dist', 'main.js');
      if (!existsSync(entry)) {
        this.logger.warnWithContext(
          `No build found for ${dir} — did you run pnpm -r build?`,
          context,
        );
        continue;
      }

      await this.tracing.traceAsync(
        `IntegrationLoaderService.load:${dir}`,
        async (span) => {
          try {
            const mod = require(require.resolve(entry, {
              paths: [integrationRoot],
            }));
            const plugin: Integration | undefined = mod.plugin;

            if (!plugin) {
              this.logger.warnWithContext(
                `Integration ${dir} missing 'plugin' export.`,
                context,
              );
              return;
            }

            result[plugin.name || dir] = plugin;
            this.logger.logWithContext(
              `✅ Loaded integration: ${plugin.name}`,
              context,
            );

            span.setAttributes({
              integration: plugin.name,
              version: plugin.version ?? 'unknown',
            });
          } catch (error) {
            this.logger.errorWithContext(
              `Failed to load integration ${dir}`,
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
    return this.integrations;
  }

  /**
   * Returns a single integration by name.
   */
  get(name: string): Integration | undefined {
    const context = { module: IntegrationLoaderService.name, method: 'get' };
    const plugin = this.integrations[name];
    if (!plugin) {
      this.logger.warnWithContext(`Integration "${name}" not found.`, context);
    }
    return plugin;
  }

  /**
   * Registers all loaded integrations with the given NestJS app.
   */
  async registerAll(app: any): Promise<void> {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'registerAll',
    };
    this.logger.logWithContext('Registering all integrations...', context);

    await this.tracing.traceAsync(
      'IntegrationLoaderService.registerAll',
      async (span) => {
        for (const plugin of Object.values(this.integrations)) {
          try {
            plugin.register(app);
            this.logger.logWithContext(
              `🔌 Registered integration: ${plugin.name}`,
              context,
            );
            span.addEvent(`Registered integration: ${plugin.name}`);
          } catch (error) {
            this.logger.errorWithContext(
              `Failed to register integration ${plugin.name}`,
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
  async registerOne(name: string, app: any): Promise<void> {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'registerOne',
    };
    const plugin = this.get(name);

    if (!plugin) {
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
          plugin.register(app);
          this.logger.logWithContext(
            `🔌 Registered integration: ${plugin.name}`,
            context,
          );
        } catch (error) {
          this.logger.errorWithContext(
            `Failed to register integration ${plugin.name}`,
            (error as Error).stack ?? '',
            context,
          );
        }
      },
    );
  }
}
