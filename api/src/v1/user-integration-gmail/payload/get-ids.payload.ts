export const USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE =
  'user-integration-gmail-content.getIds';

// TODO: build a base payload class
export class UserIntegrationGmailContentGetIdsPayload {
  constructor(value: UserIntegrationGmailContentGetIdsPayload) {
    Object.assign(this, value);
  }

  public userId: string;
  public integrationId: string;
  public nextPageToken: string;
}
