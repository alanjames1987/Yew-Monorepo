// old code

import { google } from 'googleapis';

import {
  TaskPayloadGmailGetIds,
  TaskPayloadGmailGetMessages,
} from '../../../../_payloads/src/task.payload';

import { IntegrationResponse } from '../_lib/response';
import { IntegrationSettings } from '../_lib/settings';

export class Integration {
  private oAuth2Client: any;
  private gmailClient: any;
  private channel: any;
  private queue: any;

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

  // TODO: add a better data type for value
  public configure(value: any) {
    this.channel = value.channel;
    this.queue = value.queue;
  }

  public async getIds(
    payload: TaskPayloadGmailGetIds,
  ): Promise<IntegrationResponse> {
    console.log(payload);

    // using the userId from the payload
    // get the user from the API
    // get the user's access token
    // get the user's refresh token

    // TODO: this is temporary while testing
    const accessToken = process.env.TESTING_ACCESS_TOKEN;
    const refreshToken = process.env.TESTING_REFRESH_TOKEN;

    this.oAuth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    // using the access token from the user
    // get the user's gmail emails by their id

    // if the page property exists
    // use the page to get the next page of emails

    const query: any = {};
    query.userId = 'me';
    query.maxResults = 500;

    if (payload.page) {
      query.pageToken = payload.page;
    }

    const response = await this.gmailClient.users.messages.list(query);

    // create gmail.getMessages tasks for each message

    for (const message of response.data.messages) {
      const task = new TaskPayloadGmailGetMessages({
        userId: payload.userId,
        messageId: message.id,
      });

      // await this.channel.sendToQueue(this.queue, task.toBuffer());
    }

    // create another gmail.getIds task for the next page

    if (response.data.nextPageToken) {
      const task = new TaskPayloadGmailGetIds({
        userId: payload.userId,
        page: response.data.nextPageToken,
      });

      // await this.channel.sendToQueue(this.queue, task.toBuffer());
    }

    // return the results
    // TODO: determine if we need to include any data in the response

    return new Promise((resolve) => {
      resolve({
        status: 'success',
        data: {
          results: response.data.messages,
        },
      });
    });
  }

  public getMessages(
    payload: TaskPayloadGmailGetMessages,
  ): Promise<IntegrationResponse> {
    // console.log(`running integration ${payload.integration}`);
    // console.log(`for payload ${payload.id}`);
    // console.log(`for user ${payload.userId}`);
    // console.log(`for message ${payload.messageId}`);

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
