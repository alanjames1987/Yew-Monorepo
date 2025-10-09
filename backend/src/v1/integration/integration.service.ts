import * as fs from 'fs';
import * as path from 'path';

import { Injectable } from '@nestjs/common';

// Domain Errors

export class IntegrationNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Integration with domain '${domain}' not found`);
    this.name = 'IntegrationNotFoundError';
  }
}

export class IntegrationManifestNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Manifest file not found for integration '${domain}'`);
    this.name = 'IntegrationManifestNotFoundError';
  }
}

export class IntegrationManifestParseError extends Error {
  constructor(
    public domain: string,
    public originalError: Error,
  ) {
    super(
      `Failed to parse manifest for integration '${domain}': ${originalError.message}`,
    );
    this.name = 'IntegrationManifestParseError';
  }
}

export class IntegrationIconNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Icon not found for integration '${domain}'`);
    this.name = 'IntegrationIconNotFoundError';
  }
}

// Domain Types

export interface Integration {
  domain: string;
  name: string;
  description: string;
  version: string;
  author?: string;
  // Add other manifest fields as needed
}

export interface IntegrationFilter {
  q?: string;
  // Add other filter fields as needed
}

export interface IntegrationReadManyInput {
  user?: any;
  filter?: IntegrationFilter;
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
  user?: any;
  domain: string;
}

export interface IntegrationReadOneIconInput {
  user?: any;
  domain: string;
}

// Service

@Injectable()
export class IntegrationService {
  constructor() {}

  /**
   * Reads all available integrations from the filesystem
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of integrations
   */
  async readMany(
    values: IntegrationReadManyInput,
  ): Promise<IntegrationReadManyOutput> {
    // read from the integration folder
    const files = fs.readdirSync(path.join(__dirname, '../../integration'));

    // ignore _base folder
    files.splice(0, 1);

    // for each integration directory read the manifest.json file
    const manifests: Integration[] = [];

    files.forEach((file) => {
      try {
        const manifest = JSON.parse(
          fs.readFileSync(
            path.join(__dirname, '../../integration', file, 'manifest.json'),
            'utf8',
          ),
        );

        // Add the domain (directory name) as the unique identifier
        manifest.domain = file;

        // Apply search filter if provided
        if (values.filter?.q) {
          const searchQuery = values.filter.q.toLowerCase();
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
        console.warn(`Failed to parse manifest for ${file}:`, error);
      }
    });

    // TODO: Apply sorting, skip, and limit when needed
    // For now, return all results

    return {
      total: manifests.length,
      results: manifests,
    };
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
    const domain = values.domain;

    const integrationPath = path.join(__dirname, '../../integration', domain);

    if (!fs.existsSync(integrationPath)) {
      throw new IntegrationNotFoundError(domain);
    }

    const manifestPath = path.join(integrationPath, 'manifest.json');

    if (!fs.existsSync(manifestPath)) {
      throw new IntegrationManifestNotFoundError(domain);
    }

    let manifest: any;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      throw new IntegrationManifestParseError(domain, error as Error);
    }

    // Add the domain to the manifest
    manifest.domain = domain;

    return manifest as Integration;
  }

  /**
   * Reads the icon image for an integration
   * @param values - Input containing the domain identifier
   * @returns Buffer containing the PNG image data
   * @throws {IntegrationIconNotFoundError} When icon.png file is missing
   */
  async readOneIcon(values: IntegrationReadOneIconInput): Promise<Buffer> {
    const domain = values.domain;

    const iconPath = path.join(
      __dirname,
      '../../integration',
      domain,
      'icon.png',
    );

    if (!fs.existsSync(iconPath)) {
      throw new IntegrationIconNotFoundError(domain);
    }

    const iconBuffer = fs.readFileSync(iconPath);

    return iconBuffer;
  }
}
