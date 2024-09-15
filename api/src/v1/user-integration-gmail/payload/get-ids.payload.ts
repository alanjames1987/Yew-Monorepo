import { uuidv7 } from 'uuidv7';

export const USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE =
  'user-integration-gmail-content.getIds';

// TODO: build a base payload class
export class UserIntegrationGmailContentGetIdsPayload {
  public id?: string;

  constructor(value: UserIntegrationGmailContentGetIdsPayload) {
    Object.assign(this, value);
    this.id = uuidv7();
  }

  public userId: string;
  public integrationId: string;
  public nextPageToken: string;
}
