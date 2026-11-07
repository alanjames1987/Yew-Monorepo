// Thrown by OauthFlowController's own validation of an authorize/token
// request against the client, redirect_uri, PKCE, and resource
// requirements - a single error type since every case renders the same
// way (a 400 with the message), see the controller's catch handling.
export class OauthFlowInvalidRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'oauthFlow.invalidRequest';
  }
}
