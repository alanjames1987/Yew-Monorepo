import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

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
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserIntegrationSFTPController],
  providers: [UserIntegrationSFTPService],
})
export class UserIntegrationSFTPModule {}
