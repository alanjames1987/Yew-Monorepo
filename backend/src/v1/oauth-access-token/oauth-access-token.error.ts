export class OauthAccessTokenNotFoundError extends Error {
  constructor(public id: string) {
    super(`OAuth access token with id '${id}' not found`);
    this.name = 'oauthAccessToken.notFound';
  }
}
