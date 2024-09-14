// TODO: build a base payload class
export class UserIntegrationGmailContentGetIdsPayload {
  constructor(value: UserIntegrationGmailContentGetIdsPayload) {
    Object.assign(this, value);
  }

  public userId: string;
  public integrationId: string;
  public pageToken: string;
}
