import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// controllers

import { UserIntegrationSFTPController } from './user-integration-sftp.controller';

// schemas

import {
  UserIntegrationSFTPEntity,
  UserIntegrationSFTPSchema,
} from './entities/user-integration-sftp.entity';

// services

import { UserIntegrationSFTPService } from './user-integration-sftp.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserIntegrationSFTPEntity.name,
        schema: UserIntegrationSFTPSchema,
      },
    ]),
  ],
  controllers: [UserIntegrationSFTPController],
  providers: [UserIntegrationSFTPService],
})
export class UserIntegrationSFTPModule {}
