import { uuidv7 } from 'uuidv7';

export const USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE =
  'user-integration-gmail-content.getContent';

// TODO: build a base payload class
export class UserIntegrationGmailContentGetContentPayload {
  public id?: string;

  constructor(value: UserIntegrationGmailContentGetContentPayload) {
    this.id = uuidv7();
    this.userId = value.userId + '';
    this.integrationId = value.integrationId + '';
    this.messageId = value.messageId + '';
  }

  public userId: string;
  public integrationId: string;
  public messageId: string;
}
