export class UserIntegrationContentNotFoundError extends Error {
  constructor(public id: string) {
    super(`User integration content with id '${id}' not found`);
    this.name = 'userIntegrationContent.notFound';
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
