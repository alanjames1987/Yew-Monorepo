import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { UserIntegrationRsyncController } from './user-integration-rsync.controller';

// schemas

import {
  UserIntegrationRsyncEntity,
  UserIntegrationRsyncSchema,
} from './entities/user-integration-rsync.entity';

// services

import { UserIntegrationRsyncService } from './user-integration-rsync.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserIntegrationRsyncEntity.name,
        schema: UserIntegrationRsyncSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserIntegrationRsyncController],
  providers: [UserIntegrationRsyncService],
})
export class UserIntegrationRsyncModule {}
