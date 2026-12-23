import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import {
  IntegrationCategory,
  IntegrationLoaderService,
} from '../../common/integration-loader/integration-loader.service';
import { BACKEND_URL } from '../../common/config/secrets';
import { isAscending } from '../../common/service/input';

import {
  IntegrationNotFoundError,
  IntegrationIconNotFoundError,
} from './integration.error';
import { integrationLogs } from './integration.log';
import { IntegrationAvailability } from '../../integration/_base/main';

// Domain Types

export interface Integration {
  domain: string;
  name: string;
  description: string;
  version: string;
  author: string;
  manifest: string;
  controlFlow: any;
  // Field schema driving the per-user integration-type config modal (Trello
  // X3rgINAD), e.g. Gmail's Google OAuth clientId/clientSecret. Separate from
  // controlFlow (the per-user-integration setup). Undefined for integrations
  // that have no type-level config.
  configFlow?: any;
  display: 'external' | 'internal';
  // Optional note shown when someone adds or views this integration, from
  // the manifest's "notice" field (e.g. Hello World is for testing only).
  // Unlike availability, it says nothing about whether the integration
  // can run.
  notice?: IntegrationNotice;
  // From the manifest's "edition", "community" when it has none
  edition: 'community' | 'enterprise';
  // From the manifest's "category", such as "email" or "files"
  category?: IntegrationCategory;
  // From the manifest's "keywords": more words its search matches, such
  // as its vendor. Empty when it has none
  keywords: string[];
  // How it signs in, from the manifest's "authType": "oauth" connects through
  // the provider, "credentials" takes a token or password in a form
  authType: 'oauth' | 'credentials';
  // From the integration's optional static checkAvailability() - whether it
  // can run on this install (see IntegrationAvailability).
  availability: IntegrationAvailability;
}

export interface IntegrationNotice {
  title: string;
  message?: string;
}

export interface IntegrationReadManyInput {
  q?: string;
  inDomains?: string[];
  ninDomains?: string[];
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: string | number;
}

export const INTEGRATION_SORT_KEYS = ['name', 'domain'] as const;
export type IntegrationSortKey = (typeof INTEGRATION_SORT_KEYS)[number];

// Case- and accent-insensitive, so "network share" sorts with "Network"
function compareText(a: string | undefined, b: string | undefined): number {
  return (a ?? '').localeCompare(b ?? '', 'en', { sensitivity: 'base' });
}

export interface IntegrationReadManyOutput {
  total: number;
  results: Integration[];
}

export interface IntegrationReadOneInput {
  domain: string;
}

export interface IntegrationReadOneIconInput {
  domain: string;
}

// Helper Functions

/**
 * Interpolates variables in an object by replacing {{VARIABLE}} patterns
 * @param obj - Object to interpolate (typically manifest)
 * @param vars - Variables to replace
 * @returns New object with variables replaced
 */
function interpolateVariables(obj: any, vars: Record<string, string>): any {
  const json = JSON.stringify(obj);
  const replaced = json.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    return vars[key] || `{{${key}}}`;
  });
  return JSON.parse(replaced);
}

// An integration without checkAvailability() can always run. A check that
// throws or returns something malformed counts as available too, so a bug
// in one check can't show a false warning or break the integration list.
async function readAvailability(
  IntegrationClass: any,
): Promise<IntegrationAvailability> {
  if (typeof IntegrationClass?.checkAvailability !== 'function') {
    return { available: true };
  }
  try {
    const result = await IntegrationClass.checkAvailability();
    return typeof result?.available === 'boolean'
      ? result
      : { available: true };
  } catch {
    return { available: true };
  }
}

// Service

@Injectable()
export class IntegrationService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly integrationLoader: IntegrationLoaderService,
  ) {}

  /**
   * Reads all available integrations from the IntegrationLoader
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of integrations
   */
  async readMany(
    values: IntegrationReadManyInput,
  ): Promise<IntegrationReadManyOutput> {
    const context = {
      module: IntegrationService.name,
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      searchQuery: values.q,
      inDomains: values.inDomains,
      ninDomains: values.ninDomains,
      skip: values.skip,
      limit: values.limit,
    };

    this.logger.logWithContext(integrationLogs.readManyStarting, context);

    try {
      // Get all loaded integrations from the loader
      const loadedIntegrations = this.integrationLoader.getAll();

      // Convert to array of Integration domain objects
      let results: Omit<Integration, 'availability'>[] = Object.values(
        loadedIntegrations,
      )
        // A hidden one is still found by its domain, for the people who
        // already added it
        .filter((integration) => {
          return (
            !integration.manifest.hidden ||
            (values.inDomains ?? []).includes(integration.manifest.domain)
          );
        })
        .map((integration) => ({
          domain: integration.manifest.domain,
          name: integration.manifest.name,
          description: integration.manifest.description,
          version: integration.manifest.version,
          author: integration.manifest.author,
          manifest: integration.manifest.manifest,
          controlFlow: integration.manifest.controlFlow,
          configFlow: integration.manifest.configFlow,
          display: integration.manifest.display ?? 'external',
          notice: integration.manifest.notice,
          edition: integration.manifest.edition ?? 'community',
          category: integration.manifest.category,
          keywords: integration.manifest.keywords ?? [],
          authType: integration.manifest.authType ?? 'credentials',
        }));

      // Interpolate variables in manifests
      const variables = {
        BACKEND_URL: BACKEND_URL || '',
      };

      results = results.map((integration) =>
        interpolateVariables(integration, variables),
      );

      // Apply search filter if provided
      if (values.q) {
        const searchQuery = values.q.toLowerCase();
        results = results.filter((integration) => {
          return (
            integration.name?.toLowerCase().includes(searchQuery) ||
            integration.description?.toLowerCase().includes(searchQuery) ||
            integration.domain?.toLowerCase().includes(searchQuery) ||
            integration.keywords.some((keyword) => {
              return keyword.toLowerCase().includes(searchQuery);
            })
          );
        });
      }

      // Apply domain inclusion filter if provided
      if (values.inDomains && values.inDomains.length > 0) {
        results = results.filter((integration) =>
          values.inDomains!.includes(integration.domain),
        );
      }

      // Apply domain exclusion filter if provided
      if (values.ninDomains && values.ninDomains.length > 0) {
        results = results.filter(
          (integration) => !values.ninDomains!.includes(integration.domain),
        );
      }

      // By name A to Z unless asked otherwise. The domain breaks ties, so
      // paging never repeats or skips an integration.
      const sortKey: IntegrationSortKey =
        values.sortKey === 'domain' ? 'domain' : 'name';
      const direction =
        values.sortValue === undefined || isAscending(values.sortValue)
          ? 1
          : -1;
      results.sort((a, b) => {
        return (
          direction *
          (compareText(a[sortKey], b[sortKey]) ||
            compareText(a.domain, b.domain))
        );
      });

      const total = results.length;

      // Apply pagination
      if (values.skip !== undefined) {
        results = results.slice(values.skip);
      }
      if (values.limit !== undefined) {
        results = results.slice(0, values.limit);
      }

      // Only for the page being returned - a check may probe a service.
      const withAvailability: Integration[] = await Promise.all(
        results.map(async (integration) => ({
          ...integration,
          availability: await readAvailability(
            this.integrationLoader.get(integration.domain)?.Integration,
          ),
        })),
      );

      this.logger.logWithContext(
        integrationLogs.readManyComplete.replace({
          total,
          returned: withAvailability.length,
        }),
        context,
      );

      return { total, results: withAvailability };
    } catch (error) {
      this.logger.errorWithContext(
        integrationLogs.readManyUnexpectedError.replace({
          error: (error as Error).message,
        }),
        (error as Error).stack ?? '',
        context,
      );

      throw error;
    }
  }

  /**
   * Reads a single integration by domain
   * @param values - Input containing the domain identifier
   * @returns The integration manifest with domain identifier
   * @throws {IntegrationNotFoundError} When integration is not loaded
   */
  async readOne(values: IntegrationReadOneInput): Promise<Integration> {
    const context = {
      module: IntegrationService.name,
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      domain: values.domain,
    };

    this.logger.logWithContext(integrationLogs.readOneStarting, context);

    try {
      // Get integration from loader by name (which is the domain)
      const loadedIntegration = this.integrationLoader.get(values.domain);

      if (!loadedIntegration) {
        this.logger.errorWithContext(
          integrationLogs.readOneNotFound.replace({
            domain: values.domain,
          }),
          '',
          context,
        );

        throw new IntegrationNotFoundError(values.domain);
      }

      let result: Omit<Integration, 'availability'> = {
        domain: loadedIntegration.manifest.domain,
        name: loadedIntegration.manifest.name,
        description: loadedIntegration.manifest.description,
        version: loadedIntegration.manifest.version,
        author: loadedIntegration.manifest.author,
        manifest: loadedIntegration.manifest.manifest,
        controlFlow: loadedIntegration.manifest.controlFlow,
        configFlow: loadedIntegration.manifest.configFlow,
        display: loadedIntegration.manifest.display ?? 'external',
        notice: loadedIntegration.manifest.notice,
        edition: loadedIntegration.manifest.edition ?? 'community',
        category: loadedIntegration.manifest.category,
        keywords: loadedIntegration.manifest.keywords ?? [],
        authType: loadedIntegration.manifest.authType ?? 'credentials',
      };

      // Interpolate variables in manifest
      const variables = {
        BACKEND_URL: BACKEND_URL || '',
      };

      result = interpolateVariables(result, variables);

      this.logger.logWithContext(
        integrationLogs.readOneComplete.replace({
          domain: values.domain,
          name: result.name,
        }),
        context,
      );

      return {
        ...result,
        availability: await readAvailability(loadedIntegration.Integration),
      };
    } catch (error) {
      // Only log unexpected errors (not IntegrationNotFoundError)
      if (!(error instanceof IntegrationNotFoundError)) {
        this.logger.errorWithContext(
          integrationLogs.readOneUnexpectedError.replace({
            domain: values.domain,
            error: (error as Error).message,
          }),
          (error as Error).stack ?? '',
          context,
        );
      }

      throw error;
    }
  }

  /**
   * Reads the icon image for an integration from the IntegrationLoader cache
   * @param values - Input containing the domain identifier
   * @returns Buffer containing the PNG image data
   * @throws {IntegrationIconNotFoundError} When icon is not loaded or integration not found
   */
  async readOneIcon(values: IntegrationReadOneIconInput): Promise<Buffer> {
    const context = {
      module: IntegrationService.name,
      method: 'readOneIcon',
      ...this.contextService.getLoggingContext(),
      domain: values.domain,
    };

    this.logger.logWithContext(integrationLogs.readOneIconStarting, context);

    try {
      // Get integration from loader
      const loadedIntegration = this.integrationLoader.get(values.domain);

      if (!loadedIntegration || !loadedIntegration.icon) {
        this.logger.errorWithContext(
          integrationLogs.readOneIconNotFound.replace({
            domain: values.domain,
          }),
          '',
          context,
        );

        throw new IntegrationIconNotFoundError(values.domain);
      }

      const iconBuffer = loadedIntegration.icon;

      this.logger.logWithContext(
        integrationLogs.readOneIconComplete.replace({
          domain: values.domain,
          size: iconBuffer.length,
        }),
        context,
      );

      return iconBuffer;
    } catch (error) {
      // Only log unexpected errors (not IntegrationIconNotFoundError)
      if (!(error instanceof IntegrationIconNotFoundError)) {
        this.logger.errorWithContext(
          integrationLogs.readOneIconUnexpectedError.replace({
            domain: values.domain,
            error: (error as Error).message,
          }),
          (error as Error).stack ?? '',
          context,
        );
      }

      throw error;
    }
  }
}
