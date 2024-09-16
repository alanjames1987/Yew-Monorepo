import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

import { ClientsModule, Transport } from '@nestjs/microservices';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// secrets

import { RABBITMQ_CONNECTION_URL } from '../../config/secrets';

// cron

import { UserIntegrationGmailCron } from './user-integration-gmail.cron';

// controllers

import { UserIntegrationGmailController } from './user-integration-gmail.controller';

import {
  UserIntegrationGmailContentController,
  UserIntegrationGmailContentListenerController,
} from './user-integration-gmail-content.controller';

// schemas

import {
  UserIntegrationGmailEntity,
  UserIntegrationGmailSchema,
} from './entities/user-integration-gmail.entity';

import {
  UserIntegrationGmailContentEntity,
  UserIntegrationGmailContentSchema,
} from './entities/user-integration-gmail-content.entity';

// queues

import { USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE } from './payload/get-ids.payload';

import { USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE } from './payload/get-content.payload';

// services

import { UserIntegrationGmailService } from './user-integration-gmail.service';

import { UserIntegrationGmailContentService } from './user-integration-gmail-content.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserIntegrationGmailEntity.name,
        schema: UserIntegrationGmailSchema,
      },
    ]),
    MongooseModule.forFeature([
      {
        name: UserIntegrationGmailContentEntity.name,
        schema: UserIntegrationGmailContentSchema,
      },
    ]),
    ClientsModule.register([
      {
        name: USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_CONNECTION_URL], // Make sure this environment variable is set
          queue: USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
          queueOptions: {
            durable: false,
          },
        },
      },
    ]),
    ClientsModule.register([
      {
        name: USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE,
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_CONNECTION_URL], // Make sure this environment variable is set
          queue: USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE,
          queueOptions: {
            durable: false,
          },
        },
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [
    UserIntegrationGmailController,
    UserIntegrationGmailContentController,
    UserIntegrationGmailContentListenerController,
  ],
  providers: [
    UserIntegrationGmailCron,
    UserIntegrationGmailService,
    UserIntegrationGmailContentService,
  ],
})
export class UserIntegrationGmailModule {}
