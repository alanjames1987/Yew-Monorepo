import { Injectable, Inject } from '@nestjs/common';

import { Cron, CronExpression } from '@nestjs/schedule';

import { ClientProxy } from '@nestjs/microservices';

import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { google } from 'googleapis';

// secrets

import {
  CRON_ENABLED,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
} from '../../config/secrets';

// schemas

import { UserIntegrationGmailEntity } from './entities/user-integration-gmail.entity';

// payloads

import { UserIntegrationGmailContentGetIdsPayload } from './payload/get-ids.payload';

// queues

import { USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE } from './payload/get-ids.payload';

@Injectable()
export class UserIntegrationGmailCron {
  private googleOAuth2Client: any;

  constructor(
    @InjectModel(UserIntegrationGmailEntity.name)
    private readonly userIntegrationGmailModel: Model<UserIntegrationGmailEntity>,

    @Inject(USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE)
    private readonly userIntegrationGmailContentGetIdsQueue: ClientProxy,
  ) {
    this.googleOAuth2Client = new google.auth.OAuth2(
      GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET,
      // Redirect URI (not used in this scenario, but required)
      'http://localhost',
    );
  }

  // this cron job streams over all the userIntegrationGmail records
  // it gets the access token and refresh token from the database
  // it uses the Gmail API to refresh the access token
  // once a refreshed access token is generated it updates the record in the database
  @Cron(CronExpression.EVERY_10_MINUTES)
  async refreshAccessToken() {
    // only run the cron if cron is enabled
    // when on AWS the cron server will run on it's own task in the cluster
    //   and this environment variable will be set to TRUE
    // when running as locally the cron server will run on it's own process
    // by default cron jobs are disabled
    // this is to avoid all API servers and RabbitMQ servers from running the cron
    if (!CRON_ENABLED) {
      return;
    }

    const cursor = this.userIntegrationGmailModel.find().cursor();

    for await (const record of cursor) {
      this.googleOAuth2Client.setCredentials({
        refresh_token: record.refreshToken,
      });

      let values;

      try {
        values = await this.googleOAuth2Client.getAccessToken();
      } catch (error) {
        // TODO: log the error
        console.error(error);
        // TODO: determine how we should handle this error
      }

      record.accessToken = values.res.data.access_token;
      record.expiresAt = values.res.data.expiry_date;

      await record.save();
    }
  }

  // this cron job streams over all the userIntegrationGmail records
  // and initiates the getIds task for each record
  // this is used to get the ids of all new emails
  // this will cause event EventPattern controllers to be triggered
  @Cron(CronExpression.EVERY_10_MINUTES)
  async getIds() {
    // only run the cron if cron is enabled
    // when on AWS the cron server will run on it's own task in the cluster
    //   and this environment variable will be set to TRUE
    // when running as locally the cron server will run on it's own process
    // by default cron jobs are disabled
    // this is to avoid all API servers and RabbitMQ servers from running the cron
    if (!CRON_ENABLED) {
      return;
    }

    const cursor = this.userIntegrationGmailModel.find().cursor();

    for await (const record of cursor) {
      // create a payload
      const payload: UserIntegrationGmailContentGetIdsPayload = {
        userId: record.userId + '',
        integrationId: record._id + '',
        nextPageToken: '',
      };

      // emit the task
      // the task will be picked up by the event pattern controller
      this.userIntegrationGmailContentGetIdsQueue.emit(
        USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
        new UserIntegrationGmailContentGetIdsPayload(payload),
      );
    }
  }
}
