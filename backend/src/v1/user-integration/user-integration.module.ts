import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';

// entities

import { UserIntegrationEntity } from './entities/user-integration.entity';

// controllers

import { UserIntegrationController } from './user-integration.controller';

// services

import { UserIntegrationService } from './user-integration.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserIntegrationController],
  providers: [UserIntegrationService],
  exports: [UserIntegrationService],
})
export class UserIntegrationModule {}
