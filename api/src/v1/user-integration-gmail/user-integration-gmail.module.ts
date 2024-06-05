import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// controllers

import { UserIntegrationGmailController } from './user-integration-gmail.controller';

// schemas

import {
  UserIntegrationGmailEntity,
  UserIntegrationGmailSchema,
} from './entities/user-integration-gmail.entity';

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
  ],
  controllers: [UserIntegrationGmailController],
  providers: [UserIntegrationGmailService],
})
export class UserIntegrationGmailModule {}
