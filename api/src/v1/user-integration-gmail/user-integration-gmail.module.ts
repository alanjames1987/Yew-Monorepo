import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { UserIntegrationGmailController } from './user-integration-gmail.controller';

// schemas

import {
  UserIntegrationGmailEntity,
  UserIntegrationGmailSchema,
} from './entities/user-integration-gmail.entity';

// queues

import { userIntegrationGmailQueue } from '../user-integration-gmail-content/queue/user-integration-gmail.queue';

// services

import { UserIntegrationGmailService } from './user-integration-gmail.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserIntegrationGmailEntity.name,
        schema: UserIntegrationGmailSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserIntegrationGmailController],
  providers: [UserIntegrationGmailService, userIntegrationGmailQueue],
})
export class UserIntegrationGmailModule {}
