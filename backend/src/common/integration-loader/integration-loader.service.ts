import { join } from 'path';
import { readdirSync, statSync, existsSync, readFileSync } from 'fs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';
import { ContextService } from '../context/context.service';
import { OFFLINE_MODE } from '../config/secrets';
import { integrationLoaderLogs } from './integration-loader.log';

export interface IntegrationManifest {
  domain: string;
  name: string;
  version: string;
  description: string;
  author: string;
  manifest: string;
  controlFlow: any;
  // Field schema for the per-user integration-type config modal (Trello
  // X3rgINAD) - e.g. Gmail's Google OAuth clientId/clientSecret. Separate from
  // controlFlow (per-user-integration setup). Optional; most integrations have
  // no type-level config.
  configFlow?: any;
  // Declares how the integration authenticates. OAuth-based integrations
  // require an externally reachable redirect URL and cannot run in
  // OFFLINE_MODE. Defaults to "credentials" when omitted.
  authType?: 'oauth' | 'credentials';
  credentials?: Record<
    string,
    {
      type?: string;
      required?: boolean;
      default?: any;
      description?: string;
    }
  >;
  // How a search result for this integration's content should be
  // opened. "external" (the default when omitted) links straight to
  // content.source, which is a real browsable URL for this integration
  // (e.g. the Gmail message itself). "internal" means content.source is
  // not a usable URL (e.g. FTP's raw remote file path) - the frontend
  // should open the content in its own view instead of trying to
  // navigate to it.
  display?: 'external' | 'internal';
}

export interface Integration {
  manifest: IntegrationManifest;
  Integration: any; // The Integration class
  icon: Buffer | null; // Icon image buffer, null if not found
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
        this.logger.debugWithContext(
          integrationLoaderLogs.integrationDirectorySkipped,
          { ...context, directory, path: integrationRoot },
        );
        continue;
      }

      if (directory === '_base' || directory === 'polling') {
        continue;
      }

      // Look for src/main.ts (dev) or compiled version (prod)
      const entryTs = join(integrationRoot, 'src', 'main.ts');
      const entryJs = join(integrationRoot, 'src', 'main.js');

      let entry: string | null = null;

      if (existsSync(entryTs)) {
        entry = entryTs;
      } else if (existsSync(entryJs)) {
        entry = entryJs;
      }

      if (!entry) {
        this.logger.warnWithContext(
          integrationLoaderLogs.integrationEntryNotFound,
          { ...context, directory },
        );
        continue;
      }

      await this.tracing.traceAsync(
        `IntegrationLoaderService.load:${directory}`,
        async (span) => {
          try {
            const module = await import(
              require.resolve(entry, {
                paths: [integrationRoot],
              })
            );

            const integrationFn = module.integration;

            if (!integrationFn) {
              this.logger.warnWithContext(
                {
                  code: integrationLoaderLogs.integrationMissingExport.code,
                  message: `${integrationLoaderLogs.integrationMissingExport.message} (integration: ${directory})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  entryPath: entry,
                },
              );
              return;
            }

            if (typeof integrationFn !== 'function') {
              this.logger.warnWithContext(
                {
                  code: integrationLoaderLogs.integrationExportNotFunction.code,
                  message: `${integrationLoaderLogs.integrationExportNotFunction.message} (integration: ${directory}, type: ${typeof integrationFn})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  exportType: typeof integrationFn,
                  entryPath: entry,
                },
              );
              return;
            }

            // Call the integration function to get manifest and Integration class
            const integration: Integration = integrationFn();

            if (!integration.manifest && !integration.Integration) {
              const returnedKeys =
                Object.keys(integration || {}).join(', ') || 'none';
              this.logger.warnWithContext(
                {
                  code: integrationLoaderLogs.integrationInvalidStructure.code,
                  message: `${integrationLoaderLogs.integrationInvalidStructure.message} (integration: ${directory}, returned keys: ${returnedKeys})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  returnedKeys,
                },
              );
              return;
            }

            if (!integration.manifest) {
              const returnedKeys =
                Object.keys(integration || {}).join(', ') || 'none';
              this.logger.warnWithContext(
                {
                  code: integrationLoaderLogs.integrationMissingManifest.code,
                  message: `${integrationLoaderLogs.integrationMissingManifest.message} (integration: ${directory}, returned keys: ${returnedKeys})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  returnedKeys,
                },
              );
              return;
            }

            if (!integration.Integration) {
              const returnedKeys =
                Object.keys(integration || {}).join(', ') || 'none';
              this.logger.warnWithContext(
                {
                  code: integrationLoaderLogs.integrationMissingClass.code,
                  message: `${integrationLoaderLogs.integrationMissingClass.message} (integration: ${directory}, manifest.name: ${integration.manifest.name}, returned keys: ${returnedKeys})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  integrationName: integration.manifest.name,
                  returnedKeys,
                },
              );
              return;
            }

            if (OFFLINE_MODE && integration.manifest.authType === 'oauth') {
              this.logger.logWithContext(
                {
                  code: integrationLoaderLogs.integrationSkippedOfflineMode
                    .code,
                  message: `${integrationLoaderLogs.integrationSkippedOfflineMode.message} (integration: ${directory}, domain: ${integration.manifest.domain})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  integrationDomain: integration.manifest.domain,
                },
              );
              return;
            }

            // Load icon.png if it exists
            const iconPath = join(integrationRoot, 'icon.png');
            let iconBuffer: Buffer | null = null;

            /**
             * Loading the icons into memory for ease of interaction
             * the tradeoff here is that there will be higher memory requirements
             * but there will be faster serving and this is a one time operation on the disk
             */

            if (existsSync(iconPath)) {
              try {
                iconBuffer = readFileSync(iconPath);

                this.logger.debugWithContext(
                  {
                    code: integrationLoaderLogs.integrationIconLoaded.code,
                    message: `${integrationLoaderLogs.integrationIconLoaded.message} (integration: ${directory}, size: ${iconBuffer.length} bytes)`,
                  },
                  {
                    ...context,
                    directory,
                    integrationDirectory: directory,
                    integrationName: integration.manifest.name,
                    iconSize: iconBuffer.length,
                  },
                );
              } catch (iconError) {
                this.logger.warnWithContext(
                  {
                    code: integrationLoaderLogs.integrationIconLoadFailed.code,
                    message: `${integrationLoaderLogs.integrationIconLoadFailed.message} (integration: ${directory}, error: ${(iconError as Error).message})`,
                  },
                  {
                    ...context,
                    directory,
                    integrationDirectory: directory,
                    integrationName: integration.manifest.name,
                    iconError: (iconError as Error).message,
                  },
                );
              }
            } else {
              this.logger.debugWithContext(
                {
                  code: integrationLoaderLogs.integrationIconNotFound.code,
                  message: `${integrationLoaderLogs.integrationIconNotFound.message} (integration: ${directory})`,
                },
                {
                  ...context,
                  directory,
                  integrationDirectory: directory,
                  integrationName: integration.manifest.name,
                },
              );
            }

            // Add icon to integration object
            integration.icon = iconBuffer;

            result[integration.manifest.domain || directory] = integration;

            this.logger.logWithContext(
              {
                code: integrationLoaderLogs.integrationLoadedSuccessfully.code,
                message: `${integrationLoaderLogs.integrationLoadedSuccessfully.message} (name: ${integration.manifest.name}, version: ${integration.manifest.version}, domain: ${integration.manifest.domain})`,
              },
              {
                ...context,
                integrationName: integration.manifest.name,
                integrationDirectory: directory,
                integrationVersion: integration.manifest.version,
                integrationDomain: integration.manifest.domain,
              },
            );

            span.setAttributes({
              'integration.name': integration.manifest.name,
              'integration.version': integration.manifest.version ?? 'unknown',
              'integration.domain': integration.manifest.domain ?? 'unknown',
              'integration.directory': directory,
            });
          } catch (error) {
            this.logger.errorWithContext(
              {
                code: integrationLoaderLogs.integrationLoadFailed.code,
                message: `${integrationLoaderLogs.integrationLoadFailed.message} (integration: ${directory}, error: ${(error as Error).message})`,
              },
              (error as Error).stack ?? '',
              {
                ...context,
                directory,
                integrationDirectory: directory,
                entryPath: entry,
                errorMessage: (error as Error).message,
              },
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
   * Returns an integration's manifest controlFlow without logging - used on
   * hot read paths (every user-integration response) to decide which stored
   * credential values are safe to expose. Undefined for an unknown domain.
   */
  getControlFlow(name: string): unknown {
    return this.integrations[name]?.manifest?.controlFlow;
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
      const available = Object.keys(this.integrations).join(', ') || 'none';
      this.logger.warnWithContext(
        {
          code: integrationLoaderLogs.getIntegrationNotFound.code,
          message: `${integrationLoaderLogs.getIntegrationNotFound.message} (requested: ${name}, available: ${available})`,
        },
        {
          ...context,
          requestedIntegrationName: name,
          availableIntegrations: available,
          loadedIntegrationCount: Object.keys(this.integrations).length,
        },
      );
    }

    return integration;
  }

  /**
   * Returns an instantiated integration by name.
   */
  getInstance(
    name: string,
    credentials: any,
    contentExists?: any,
    credentialService?: any,
    userIntegrationId?: string,
    logger?: any,
    contentStateReader?: any,
    knownExternalIdsReader?: any,
  ): any | undefined {
    const context = {
      module: IntegrationLoaderService.name,
      method: 'getInstance',
      ...this.contextService.getLoggingContext(),
      integrationName: name,
    };

    const integration = this.get(name);

    if (!integration) {
      // get() already logs a warning
      return undefined;
    }

    try {
      const instance = new integration.Integration(
        credentials,
        contentExists,
        credentialService,
        userIntegrationId,
        logger || this.logger, // Use provided logger or fall back to this.logger
        contentStateReader,
        integration.manifest,
        knownExternalIdsReader,
      );
      return instance;
    } catch (error) {
      this.logger.errorWithContext(
        integrationLoaderLogs.instantiationFailed.replace({
          name,
          error: (error as Error).message,
        }),
        (error as Error).stack ?? '',
        context,
      );
      this.tracing.recordException(error as Error);
      return undefined;
    }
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

    const integrationCount = Object.keys(this.integrations).length;

    this.logger.logWithContext(
      integrationLoaderLogs.registerAllIntegrationsStarting,
      { ...context, integrationCount },
    );

    await this.tracing.traceAsync(
      'IntegrationLoaderService.registerAll',
      async (span) => {
        span.setAttributes({ 'integrations.count': integrationCount });

        for (const integration of Object.values(this.integrations)) {
          try {
            // Instantiate the Integration class with the application
            new integration.Integration(application);

            this.logger.logWithContext(
              {
                code: integrationLoaderLogs.registerAllIntegrationRegistered
                  .code,
                message: `${integrationLoaderLogs.registerAllIntegrationRegistered.message} (name: ${integration.manifest.name}, version: ${integration.manifest.version})`,
              },
              {
                ...context,
                integrationName: integration.manifest.name,
                integrationVersion: integration.manifest.version,
                integrationDomain: integration.manifest.domain,
              },
            );

            span.addEvent(
              `Registered integration: ${integration.manifest.name}`,
              {
                'integration.name': integration.manifest.name,
                'integration.version': integration.manifest.version,
                'integration.domain': integration.manifest.domain,
              },
            );
          } catch (error) {
            this.logger.errorWithContext(
              {
                code: integrationLoaderLogs.registerAllIntegrationFailed.code,
                message: `${integrationLoaderLogs.registerAllIntegrationFailed.message} (name: ${integration.manifest.name}, error: ${(error as Error).message})`,
              },
              (error as Error).stack ?? '',
              {
                ...context,
                integrationName: integration.manifest.name,
                integrationVersion: integration.manifest.version,
                integrationDomain: integration.manifest.domain,
                errorMessage: (error as Error).message,
              },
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
      const available = Object.keys(this.integrations).join(', ') || 'none';
      this.logger.warnWithContext(
        {
          code: integrationLoaderLogs.registerOneIntegrationNotFound.code,
          message: `${integrationLoaderLogs.registerOneIntegrationNotFound.message} (requested: ${name}, available: ${available})`,
        },
        {
          ...context,
          requestedIntegrationName: name,
          availableIntegrations: available,
        },
      );
      return;
    }

    await this.tracing.traceAsync(
      `IntegrationLoaderService.register:${name}`,
      async (span) => {
        span.setAttributes({
          'integration.name': integration.manifest.name,
          'integration.version': integration.manifest.version,
          'integration.domain': integration.manifest.domain,
        });

        try {
          // Instantiate the Integration class with the application
          new integration.Integration(application);

          this.logger.logWithContext(
            {
              code: integrationLoaderLogs.registerOneIntegrationRegistered.code,
              message: `${integrationLoaderLogs.registerOneIntegrationRegistered.message} (name: ${integration.manifest.name}, version: ${integration.manifest.version})`,
            },
            {
              ...context,
              integrationName: integration.manifest.name,
              integrationVersion: integration.manifest.version,
              integrationDomain: integration.manifest.domain,
            },
          );
        } catch (error) {
          this.logger.errorWithContext(
            {
              code: integrationLoaderLogs.registerOneIntegrationFailed.code,
              message: `${integrationLoaderLogs.registerOneIntegrationFailed.message} (name: ${integration.manifest.name}, error: ${(error as Error).message})`,
            },
            (error as Error).stack ?? '',
            {
              ...context,
              integrationName: integration.manifest.name,
              integrationVersion: integration.manifest.version,
              integrationDomain: integration.manifest.domain,
              errorMessage: (error as Error).message,
            },
          );

          this.tracing.recordException(error as Error);
          throw error;
        }
      },
    );
  }
}
