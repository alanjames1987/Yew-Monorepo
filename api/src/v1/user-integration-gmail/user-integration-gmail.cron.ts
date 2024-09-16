import { Injectable } from '@nestjs/common';

import { Cron, CronExpression } from '@nestjs/schedule';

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

@Injectable()
export class UserIntegrationGmailCron {
  constructor(
    @InjectModel(UserIntegrationGmailEntity.name)
    private readonly userIntegrationGmailModel: Model<UserIntegrationGmailEntity>,
  ) {}

  // this cron job streams over all the userIntegrationGmail records
  // it gets the access token and refresh token from the database
  // it uses the Gmail API to refresh the access token
  // once a refreshed access token is generated it updates the record in the database
  @Cron(CronExpression.EVERY_10_SECONDS)
  async refreshAccessToken() {
    // only run the cron if cron is enabled
    // when on AWS the cron server will run on it's own task in the cluster
    // when running as locally the cron server will run on it's own process
    // by default cron jobs are disabled
    // this is to avoid all API servers and RabbitMQ servers from running the cron
    if (!CRON_ENABLED) {
      return;
    }

    // create the Google oAuth2 client
    const googleOAuth2Client = new google.auth.OAuth2();

    const cursor = this.userIntegrationGmailModel.find().cursor();

    for await (const record of cursor) {
      const googleOAuth2Client = new google.auth.OAuth2(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        // Redirect URI (not used in this scenario, but required)
        'http://localhost',
      );

      googleOAuth2Client.setCredentials({
        refresh_token: record.refreshToken,
      });

      let values;

      try {
        values = await googleOAuth2Client.getAccessToken();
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
}
