export class UserIntegrationContentNotFoundError extends Error {
  constructor(public id: string) {
    super(`User integration content with id '${id}' not found`);
    this.name = 'userIntegrationContent.notFound';
  }
}

// Thrown when the DB-level unique index on (userIntegrationId, externalId)
// rejects an insert - i.e. this exact content was already saved, almost
// always by a concurrently-processed task that won the race. Callers
// should treat this as a benign "already saved," not a real failure.
export class UserIntegrationContentDuplicateError extends Error {
  constructor(
    public userIntegrationId: string,
    public externalId: string,
  ) {
    super(
      `Content for external ID '${externalId}' on user-integration '${userIntegrationId}' already exists`,
    );
    this.name = 'userIntegrationContent.duplicate';
  }
}

export class UserIntegrationContentLargeContentWarning extends Error {
  constructor(
    public contentSize: number,
    public integrationDomain: string,
    public contentType: string,
  ) {
    super(
      `Large content detected: ${contentSize} bytes for ${integrationDomain}/${contentType}. Consider external storage.`,
    );
    this.name = 'userIntegrationContent.largeContentWarning';
  }
}
