export const ERROR_CODES = {
  NOT_FOUND: 'integration.notFound',
  ICON_NOT_FOUND: 'integration.iconNotFound',
} as const;

export class IntegrationNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Integration with domain '${domain}' not found`);
    this.name = ERROR_CODES.NOT_FOUND;
  }
}

export class IntegrationIconNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Icon not found for user-integration '${domain}'`);
    this.name = ERROR_CODES.ICON_NOT_FOUND;
  }
}
