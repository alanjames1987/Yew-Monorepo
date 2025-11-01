import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { CustomTracingService } from '../../common/tracing/tracing.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';

import {
  IntegrationNotFoundError,
  IntegrationIconNotFoundError,
} from './integration.error';
import { integrationLogs } from './integration.log';

// Domain Types

export interface Integration {
  domain: string;
  name: string;
  description: string;
  version: string;
  author?: string;
}

export interface IntegrationReadManyInput {
  q?: string;
  skip?: number;
  limit?: number;
  sortKey?: string;
  sortValue?: string;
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

// Service

@Injectable()
export class IntegrationService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly tracingService: CustomTracingService,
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
    return await this.tracingService.traceAsync(
      'IntegrationService.readMany',
      async (span) => {
        const context = {
          module: IntegrationService.name,
          method: 'readMany',
          ...this.contextService.getLoggingContext(),
          searchQuery: values.q,
          skip: values.skip,
          limit: values.limit,
        };

        this.logger.logWithContext(integrationLogs.readManyStarting, context);

        span.setAttributes({
          'service.name': 'IntegrationService',
          'service.method': 'readMany',
          'filter.q': values.q || '',
          'pagination.skip': values.skip || 0,
          'pagination.limit': values.limit || 0,
        });

        try {
          // Get all loaded integrations from the loader
          const loadedIntegrations = this.integrationLoader.getAll();

          // Convert to array of Integration domain objects
          let results: Integration[] = Object.values(loadedIntegrations).map(
            (integration) => ({
              domain: integration.manifest.domain,
              name: integration.manifest.name,
              description: integration.manifest.description,
              version: integration.manifest.version,
              author: integration.manifest.author,
            }),
          );

          // Apply search filter if provided
          if (values.q) {
            const searchQuery = values.q.toLowerCase();
            results = results.filter((integration) => {
              return (
                integration.name?.toLowerCase().includes(searchQuery) ||
                integration.description?.toLowerCase().includes(searchQuery) ||
                integration.domain?.toLowerCase().includes(searchQuery)
              );
            });
          }

          // Apply sorting
          if (values.sortKey && values.sortValue) {
            const sortOrder = values.sortValue === 'asc' ? 1 : -1;
            results.sort((a, b) => {
              const aValue = a[values.sortKey as keyof Integration] || '';
              const bValue = b[values.sortKey as keyof Integration] || '';
              return aValue > bValue ? sortOrder : -sortOrder;
            });
          }

          const total = results.length;

          // Apply pagination
          if (values.skip !== undefined) {
            results = results.slice(values.skip);
          }
          if (values.limit !== undefined) {
            results = results.slice(0, values.limit);
          }

          span.setAttributes({
            'result.total': total,
            'result.returned': results.length,
            'result.filtered': values.q ? true : false,
          });

          this.logger.logWithContext(
            integrationLogs.readManyComplete.replace({
              total,
              returned: results.length,
            }),
            context,
          );

          return { total, results };
        } catch (error) {
          this.tracingService.recordException(error as Error);

          this.logger.errorWithContext(
            integrationLogs.readManyUnexpectedError.replace({
              error: (error as Error).message,
            }),
            (error as Error).stack ?? '',
            context,
          );

          throw error;
        }
      },
    );
  }

  /**
   * Reads a single integration by domain
   * @param values - Input containing the domain identifier
   * @returns The integration manifest with domain identifier
   * @throws {IntegrationNotFoundError} When integration is not loaded
   */
  async readOne(values: IntegrationReadOneInput): Promise<Integration> {
    return await this.tracingService.traceAsync(
      'IntegrationService.readOne',
      async (span) => {
        const context = {
          module: IntegrationService.name,
          method: 'readOne',
          ...this.contextService.getLoggingContext(),
          domain: values.domain,
        };

        this.logger.logWithContext(integrationLogs.readOneStarting, context);

        span.setAttributes({
          'service.name': 'IntegrationService',
          'service.method': 'readOne',
          'integration.domain': values.domain,
        });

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

            span.addEvent('integration.not_found', {
              'integration.domain': values.domain,
            });

            throw new IntegrationNotFoundError(values.domain);
          }

          const result: Integration = {
            domain: loadedIntegration.manifest.domain,
            name: loadedIntegration.manifest.name,
            description: loadedIntegration.manifest.description,
            version: loadedIntegration.manifest.version,
            author: loadedIntegration.manifest.author,
          };

          span.setAttributes({
            'integration.found': true,
            'integration.name': result.name,
            'integration.version': result.version,
          });

          this.logger.logWithContext(
            integrationLogs.readOneComplete.replace({
              domain: values.domain,
              name: result.name,
            }),
            context,
          );

          return result;
        } catch (error) {
          // Only log unexpected errors (not IntegrationNotFoundError)
          if (!(error instanceof IntegrationNotFoundError)) {
            this.tracingService.recordException(error as Error);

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
      },
    );
  }

  /**
   * Reads the icon image for an integration from the IntegrationLoader cache
   * @param values - Input containing the domain identifier
   * @returns Buffer containing the PNG image data
   * @throws {IntegrationIconNotFoundError} When icon is not loaded or integration not found
   */
  async readOneIcon(values: IntegrationReadOneIconInput): Promise<Buffer> {
    return await this.tracingService.traceAsync(
      'IntegrationService.readOneIcon',
      async (span) => {
        const context = {
          module: IntegrationService.name,
          method: 'readOneIcon',
          ...this.contextService.getLoggingContext(),
          domain: values.domain,
        };

        this.logger.logWithContext(
          integrationLogs.readOneIconStarting,
          context,
        );

        span.setAttributes({
          'service.name': 'IntegrationService',
          'service.method': 'readOneIcon',
          'integration.domain': values.domain,
          'file.type': 'icon',
        });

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

            span.addEvent('icon.not_found', {
              'integration.domain': values.domain,
            });

            throw new IntegrationIconNotFoundError(values.domain);
          }

          const iconBuffer = loadedIntegration.icon;

          span.setAttributes({
            'icon.found': true,
            'icon.size_bytes': iconBuffer.length,
          });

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
            this.tracingService.recordException(error as Error);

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
      },
    );
  }
}
