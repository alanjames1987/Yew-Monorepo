export class OauthConsentNotFoundError extends Error {
  constructor(public id: string) {
    super(`OAuth consent with id '${id}' not found`);
    this.name = 'oauthConsent.notFound';
  }
}
