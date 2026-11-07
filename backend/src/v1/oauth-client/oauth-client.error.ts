export class OauthClientNotFoundError extends Error {
  constructor(public id: string) {
    super(`OAuth client with id '${id}' not found`);
    this.name = 'oauthClient.notFound';
  }
}

export class OauthClientInvalidRedirectUriError extends Error {
  constructor(
    public clientId: string,
    public redirectUri: string,
  ) {
    super(
      `redirect_uri '${redirectUri}' is not registered for client '${clientId}'`,
    );
    this.name = 'oauthClient.invalidRedirectUri';
  }
}
