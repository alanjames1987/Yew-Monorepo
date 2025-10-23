import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { UserIntegrationGoogleCalendarController } from './user-integration-google-calendar.controller';

// schemas

import {
  UserIntegrationGoogleCalendarEntity,
  UserIntegrationGoogleCalendarSchema,
} from './entities/user-integration-google-calendar.entity';

// services

import { UserIntegrationGoogleCalendarService } from './user-integration-google-calendar.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserIntegrationGoogleCalendarEntity.name,
        schema: UserIntegrationGoogleCalendarSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserIntegrationGoogleCalendarController],
  providers: [UserIntegrationGoogleCalendarService],
})
export class UserIntegrationGoogleCalendarModule {}
