export class OauthRefreshTokenNotFoundError extends Error {
  constructor(public id: string) {
    super(`OAuth refresh token with id '${id}' not found`);
    this.name = 'oauthRefreshToken.notFound';
  }
}

export class OauthRefreshTokenInvalidError extends Error {
  constructor() {
    super('Refresh token is invalid, expired, or already used');
    this.name = 'oauthRefreshToken.invalid';
  }
}
