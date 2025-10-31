import * as fs from 'fs';
import * as path from 'path';

import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { CustomTracingService } from '../../common/tracing/tracing.service';
import { CustomMetricsService } from '../../common/metrics/metrics.service';
import { ContextService } from '../../common/context/context.service';

import {
  IntegrationNotFoundError,
  IntegrationManifestNotFoundError,
  IntegrationManifestParseError,
  IntegrationIconNotFoundError,
} from './integration.error';

// Domain Types

export interface Integration {
  domain: string;
  name: string;
  description: string;
  version: string;
  author?: string;
  // Add other manifest fields as needed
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
    private readonly metricsService: CustomMetricsService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Reads all available integrations from the filesystem
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of integrations
   */
  async readMany(
    values: IntegrationReadManyInput,
  ): Promise<IntegrationReadManyOutput> {
    return await this.tracingService.traceAsync(
      'IntegrationService.readMany',
      async (span) => {
        const startTime = Date.now();

        // Get context from ContextService instead of parameters
        const context = {
          module: 'IntegrationService',
          method: 'readMany',
          ...this.contextService.getLoggingContext(),
        };

        // Add span attributes
        span.setAttributes({
          'service.name': 'IntegrationService',
          'service.method': 'readMany',
          'user.id': this.contextService.getUserIdOr('anonymous'),
          'request.id': this.contextService.getRequestIdOr(''),
          'filter.q': values.q || '',
        });

        this.logger.logWithContext('Starting readMany', context);

        try {
          // read from the integration folder
          const files = fs.readdirSync(
            path.join(__dirname, '../../integration'),
          );

          // ignore _base folder
          files.splice(0, 1);

          // for each integration directory read the manifest.json file
          const manifests: Integration[] = [];

          files.forEach((file) => {
            try {
              const manifest = JSON.parse(
                fs.readFileSync(
                  path.join(
                    __dirname,
                    '../../integration',
                    file,
                    'manifest.json',
                  ),
                  'utf8',
                ),
              );

              // Add the domain (directory name) as the unique identifier
              manifest.domain = file;

              // Apply search filter if provided
              if (values.q) {
                const searchQuery = values.q.toLowerCase();
                const matchesSearch =
                  manifest.name?.toLowerCase().includes(searchQuery) ||
                  manifest.description?.toLowerCase().includes(searchQuery) ||
                  file.toLowerCase().includes(searchQuery);

                if (matchesSearch) {
                  manifests.push(manifest);
                }
              } else {
                manifests.push(manifest);
              }
            } catch (error) {
              // Skip integrations with invalid manifests
              this.logger.warnWithContext(
                `Failed to parse manifest for ${file}`,
                {
                  ...context,
                  file,
                  error: error instanceof Error ? error.message : String(error),
                },
              );

              // Count manifest parse errors
              this.metricsService.incrementCounter(
                'integration_manifest_errors_total',
                {
                  file,
                },
              );
            }
          });

          // TODO: Apply sorting, skip, and limit when needed
          // For now, return all results

          const result = {
            total: manifests.length,
            results: manifests,
          };

          // Record metrics
          const duration = (Date.now() - startTime) / 1000;
          this.metricsService.recordHistogram(
            'service_method_duration_seconds',
            duration,
            {
              service: 'IntegrationService',
              method: 'readMany',
              status: 'success',
            },
          );

          this.metricsService.recordHistogram(
            'integration_query_result_count',
            result.total,
            {
              operation: 'readMany',
            },
          );

          // Add span attributes for result
          span.setAttributes({
            'result.count': result.total,
            'result.filtered': values.q ? true : false,
          });

          this.logger.logWithContext('Completed readMany', {
            ...context,
            total: result.total,
          });

          return result;
        } catch (error) {
          // Record error metrics
          const duration = (Date.now() - startTime) / 1000;
          this.metricsService.incrementCounter('service_errors_total', {
            service: 'IntegrationService',
            method: 'readMany',
            error_type: error.constructor.name,
          });

          this.metricsService.recordHistogram(
            'service_method_duration_seconds',
            duration,
            {
              service: 'IntegrationService',
              method: 'readMany',
              status: 'error',
            },
          );

          // Record exception in span
          span.recordException(error as Error);

          this.logger.errorWithContext(
            'Error in readMany',
            error instanceof Error ? error.stack || '' : String(error),
            {
              ...context,
              error: error instanceof Error ? error.message : String(error),
            },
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
   * @throws {IntegrationNotFoundError} When integration directory doesn't exist
   * @throws {IntegrationManifestNotFoundError} When manifest.json file is missing
   * @throws {IntegrationManifestParseError} When manifest.json cannot be parsed
   */
  async readOne(values: IntegrationReadOneInput): Promise<Integration> {
    return await this.tracingService.traceAsync(
      'IntegrationService.readOne',
      async (span) => {
        const startTime = Date.now();

        // Get context from ContextService instead of parameters
        const context = {
          module: 'IntegrationService',
          method: 'readOne',
          ...this.contextService.getLoggingContext(),
          domain: values.domain,
        };

        // Add span attributes
        span.setAttributes({
          'service.name': 'IntegrationService',
          'service.method': 'readOne',
          'user.id': this.contextService.getUserIdOr('anonymous'),
          'request.id': this.contextService.getRequestIdOr(''),
          'integration.domain': values.domain,
        });

        this.logger.logWithContext('Starting readOne', context);

        try {
          const domain = values.domain;

          const integrationPath = path.join(
            __dirname,
            '../../integration',
            domain,
          );

          if (!fs.existsSync(integrationPath)) {
            // Count not found errors
            this.metricsService.incrementCounter(
              'integration_not_found_total',
              {
                domain,
              },
            );

            span.addEvent('integration.not_found', {
              'integration.domain': domain,
            });

            this.logger.errorWithContext(
              `Integration not found: ${domain}`,
              '',
              context,
            );
            throw new IntegrationNotFoundError(domain);
          }

          const manifestPath = path.join(integrationPath, 'manifest.json');

          if (!fs.existsSync(manifestPath)) {
            // Count manifest not found errors
            this.metricsService.incrementCounter(
              'integration_manifest_not_found_total',
              {
                domain,
              },
            );

            span.addEvent('manifest.not_found', {
              'integration.domain': domain,
            });

            this.logger.errorWithContext(
              `Manifest not found for integration: ${domain}`,
              '',
              context,
            );
            throw new IntegrationManifestNotFoundError(domain);
          }

          let manifest: any;
          try {
            manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          } catch (error) {
            // Count parse errors
            this.metricsService.incrementCounter(
              'integration_manifest_parse_errors_total',
              {
                domain,
              },
            );

            span.addEvent('manifest.parse_error', {
              'integration.domain': domain,
            });

            this.logger.errorWithContext(
              `Failed to parse manifest for integration: ${domain}`,
              error instanceof Error ? error.stack || '' : String(error),
              context,
            );
            throw new IntegrationManifestParseError(domain, error as Error);
          }

          // Add the domain to the manifest
          manifest.domain = domain;

          // Record success metrics
          const duration = (Date.now() - startTime) / 1000;
          this.metricsService.recordHistogram(
            'service_method_duration_seconds',
            duration,
            {
              service: 'IntegrationService',
              method: 'readOne',
              status: 'success',
            },
          );

          this.metricsService.incrementCounter('integration_read_total', {
            domain,
            status: 'success',
          });

          // Add success span attributes
          span.setAttributes({
            'integration.found': true,
            'integration.name': manifest.name || '',
          });

          this.logger.logWithContext('Completed readOne', {
            ...context,
            integrationName: manifest.name,
          });

          return manifest as Integration;
        } catch (error) {
          // Record error metrics
          const duration = (Date.now() - startTime) / 1000;

          if (
            !(error instanceof IntegrationNotFoundError) &&
            !(error instanceof IntegrationManifestNotFoundError) &&
            !(error instanceof IntegrationManifestParseError)
          ) {
            this.metricsService.incrementCounter('service_errors_total', {
              service: 'IntegrationService',
              method: 'readOne',
              error_type: error.constructor.name,
            });

            this.metricsService.recordHistogram(
              'service_method_duration_seconds',
              duration,
              {
                service: 'IntegrationService',
                method: 'readOne',
                status: 'error',
              },
            );

            // Record exception in span
            span.recordException(error as Error);

            this.logger.errorWithContext(
              'Error in readOne',
              error instanceof Error ? error.stack || '' : String(error),
              {
                ...context,
                error: error instanceof Error ? error.message : String(error),
              },
            );
          }
          throw error;
        }
      },
    );
  }

  /**
   * Reads the icon image for an integration
   * @param values - Input containing the domain identifier
   * @returns Buffer containing the PNG image data
   * @throws {IntegrationIconNotFoundError} When icon.png file is missing
   */
  async readOneIcon(values: IntegrationReadOneIconInput): Promise<Buffer> {
    return await this.tracingService.traceAsync(
      'IntegrationService.readOneIcon',
      async (span) => {
        const startTime = Date.now();

        // Get context from ContextService instead of parameters
        const context = {
          module: 'IntegrationService',
          method: 'readOneIcon',
          ...this.contextService.getLoggingContext(),
          domain: values.domain,
        };

        // Add span attributes
        span.setAttributes({
          'service.name': 'IntegrationService',
          'service.method': 'readOneIcon',
          'user.id': this.contextService.getUserIdOr('anonymous'),
          'request.id': this.contextService.getRequestIdOr(''),
          'integration.domain': values.domain,
          'file.type': 'icon',
        });

        this.logger.logWithContext('Starting readOneIcon', context);

        try {
          const domain = values.domain;

          const iconPath = path.join(
            __dirname,
            '../../integration',
            domain,
            'icon.png',
          );

          if (!fs.existsSync(iconPath)) {
            // Count icon not found errors
            this.metricsService.incrementCounter(
              'integration_icon_not_found_total',
              {
                domain,
              },
            );

            span.addEvent('icon.not_found', { 'integration.domain': domain });

            this.logger.errorWithContext(
              `Icon not found for integration: ${domain}`,
              '',
              context,
            );
            throw new IntegrationIconNotFoundError(domain);
          }

          const iconBuffer = fs.readFileSync(iconPath);

          // Record success metrics
          const duration = (Date.now() - startTime) / 1000;
          this.metricsService.recordHistogram(
            'service_method_duration_seconds',
            duration,
            {
              service: 'IntegrationService',
              method: 'readOneIcon',
              status: 'success',
            },
          );

          this.metricsService.incrementCounter('integration_icon_read_total', {
            domain,
            status: 'success',
          });

          this.metricsService.recordHistogram(
            'file_size_bytes',
            iconBuffer.length,
            {
              file_type: 'icon',
              domain,
            },
          );

          // Add success span attributes
          span.setAttributes({
            'icon.found': true,
            'icon.size_bytes': iconBuffer.length,
          });

          this.logger.logWithContext('Completed readOneIcon', {
            ...context,
            bufferSize: iconBuffer.length,
          });

          return iconBuffer;
        } catch (error) {
          // Record error metrics
          const duration = (Date.now() - startTime) / 1000;

          if (!(error instanceof IntegrationIconNotFoundError)) {
            this.metricsService.incrementCounter('service_errors_total', {
              service: 'IntegrationService',
              method: 'readOneIcon',
              error_type: error.constructor.name,
            });

            this.metricsService.recordHistogram(
              'service_method_duration_seconds',
              duration,
              {
                service: 'IntegrationService',
                method: 'readOneIcon',
                status: 'error',
              },
            );

            // Record exception in span
            span.recordException(error as Error);

            this.logger.errorWithContext(
              'Error in readOneIcon',
              error instanceof Error ? error.stack || '' : String(error),
              {
                ...context,
                error: error instanceof Error ? error.message : String(error),
              },
            );
          }
          throw error;
        }
      },
    );
  }
}
