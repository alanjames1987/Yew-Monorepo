import { google } from 'googleapis';

import { TaskPayload } from '../../../../_payloads/src/task.payload';

import { IntegrationResponse } from '../_lib/response';
import { IntegrationSettings } from '../_lib/settings';

export class Integration {
  private oAuth2Client: any;
  private gmailClient: any;

  constructor(value: IntegrationSettings) {
    Object.assign(this, value);

    // create the Google oAuth2 client
    this.oAuth2Client = new google.auth.OAuth2();

    // create the Gmail API client
    this.gmailClient = google.gmail({
      version: 'v1',
      auth: this.oAuth2Client,
    });
  }

  public async getIds(payload: TaskPayload): Promise<IntegrationResponse> {
    console.log(payload);

    // using the userId from the payload
    // get the user from the API
    // get the user's access token
    // get the user's refresh token

    const accessToken = process.env.TESTING_ACCESS_TOKEN;
    const refreshToken = process.env.TESTING_REFRESH_TOKEN;

    // using the access token from the user
    // get the user's gmail emails by their id

    // if the page property exists
    // use the page to get the next page of emails

    this.oAuth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    const response = await this.gmailClient.users.messages.list({
      userId: 'me',
      maxResults: 500,
    });

    console.log(response.data);

    return new Promise((resolve) => {
      resolve({
        status: 'success',
        data: {
          results: response.data.messages,
          page: response.data.nextPageToken,
        },
      });
    });
  }

  public getMessages(payload: TaskPayload): Promise<IntegrationResponse> {
    console.log(`running integration ${payload.integration}`);
    console.log(`for payload ${payload.id}`);
    console.log(`for user ${payload.userId}`);

    return new Promise((resolve) => {
      resolve({
        status: 'success',
        data: {
          test: 'test',
        },
      });
    });
  }
}
