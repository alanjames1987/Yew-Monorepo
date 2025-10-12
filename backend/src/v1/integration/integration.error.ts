export const ERROR_CODES = {
  USER_DUPLICATE_CREATION: 'integration.duplicateCreation',
} as const;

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



const userName = 'Alan James';