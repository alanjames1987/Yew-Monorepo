import { join } from 'path';
import { readdirSync, statSync, existsSync, readFileSync } from 'fs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../logger/logger.service';
import { CustomTracingService } from '../tracing/tracing.service';
import { ContextService } from '../context/context.service';
import { integrationLoaderLogs } from './integration-loader.log';
import type {
  BaseIntegration,
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationAvailability,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
} from '../../integration/_base/main';

export interface IntegrationManifestField {
  type?: string;
  label?: string;
  required?: boolean;
  default?: unknown;
  description?: string;
  min?: number;
}

/** Where an integration is listed, such as on the website's Integrations page. */
export const INTEGRATION_CATEGORIES = [
  'email',
  'calendar',
  'files',
  'issues',
  'chat',
  'notes',
  'support',
  'media',
  'web',
  'testing',
] as const;
export type IntegrationCategory = (typeof INTEGRATION_CATEGORIES)[number];

export interface IntegrationManifest {
  domain: string;
  name: string;
  version: string;
  description: string;
  author: string;
  manifest: string;
  // The per-user-integration setup form, as the frontend renders it
  controlFlow: unknown;
  // Field schema for the per-user integration-type config modal (Trello
  // X3rgINAD) - e.g. Gmail's Google OAuth clientId/clientSecret. Separate from
  // controlFlow (per-user-integration setup). Optional; most integrations have
  // no type-level config.
  configFlow?: unknown;
  // Declares how the integration authenticates. OAuth-based integrations
  // need an externally reachable redirect URL. Defaults to "credentials"
  // when omitted.
  authType?: 'oauth' | 'credentials';
  credentials?: Record<string, IntegrationManifestField>;
  // Per-user-integration settings with defaults, read by the integration
  // itself (e.g. Google Calendar's maxFutureDays)
  config?: Record<string, IntegrationManifestField>;
  // How a search result for this integration's content should be
  // opened. "external" (the default when omitted) links straight to
  // content.source, which is a real browsable URL for this integration
  // (e.g. the Gmail message itself). "internal" means content.source is
  // not a usable URL (e.g. FTP's raw remote file path) - the frontend
  // should open the content in its own view instead of trying to
  // navigate to it.
  display?: 'external' | 'internal';
  // Optional note the frontend shows when someone adds or views the
  // integration (e.g. Hello World: "For testing only"). Purely
  // informational - availability is checkAvailability()'s job.
  notice?: { title: string; message?: string };
  // Which edition it belongs to. "enterprise" for integrations meant for
  // companies, such as Slack. Only a label for now; it doesn't hide anything.
  // Defaults to "community" when omitted.
  edition?: 'community' | 'enterprise';
  // Left out of the integration list, so nobody new finds it to add it. It
  // still loads and syncs, and the list returns it when asked for its domain
  // (inDomains), so the people who already added it still see it.
  hidden?: boolean;
  // What kind of source it is, for grouping and filtering lists of
  // integrations. Every integration has one (integration-loader.spec.ts).
  category?: IntegrationCategory;
  // More words it's found by when searching the integration list: its
  // vendor ("atlassian" for Jira, Confluence and Trello), other names
  // ("bug tracker"), and compatible products ("minio" for S3). Lowercase.
  keywords?: string[];
}

/** An integration's class, as its folder exports it. */
export type IntegrationClass = (new (
  ...args: ConstructorParameters<typeof BaseIntegration>
) => BaseIntegration) & {
  checkAvailability?: () => Promise<IntegrationAvailability>;
  // OAuth integrations only (Gmail, Google Calendar). integrationConfig is
  // the user's config for the integration type, e.g. Google client id.
  generateAuthorizationUrl?: (
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ) => string;
  exchangeCodeForTokens?: (
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
  validateTokens?: (tokens: Record<string, unknown>) => IntegrationCredentials;
};

export interface Integration {
  manifest: IntegrationManifest;
  Integration: IntegrationClass;
  icon: Buffer | null; // Icon image buffer, null if not found
}

/**
 * What an integration's main.ts exports as `integration`: its manifest and
 * class. The loader adds the icon.
 */
export type IntegrationExport = () => Pick<
  Integration,
  'manifest' | 'Integration'
>;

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
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ): BaseIntegration | undefined {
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
   * Constructs each loaded integration once, with empty credentials, so one
   * that can't even be constructed is logged at boot rather than on its
   * first task.
   */
  async registerAll(): Promise<void> {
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
            new integration.Integration({});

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
  async registerOne(name: string): Promise<void> {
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
          new integration.Integration({});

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
