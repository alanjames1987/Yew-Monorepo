export const USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE =
  'user-integration-gmail-content.getContent';

// TODO: build a base payload class
export class UserIntegrationGmailContentGetContentPayload {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public userId: string;
  public integrationId: string;
  public messageId: string;
}
