import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
import { UserIntegrationContentModule } from '../user-integration-content/user-integration-content.module';

// entities

import { UserIntegrationEntity } from './entities/user-integration.entity';

// controllers

import { UserIntegrationController } from './user-integration.controller';
import { UserIntegrationDebugController } from './user-integration-debug.controller';

// services

import { UserIntegrationService } from './user-integration.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationEntity]),
    forwardRef(() => AuthorizationModule),
    IntegrationLoaderModule,
    // Needed so deleteOne() can cascade the soft delete to this
    // integration's content rows - see UserIntegrationService.deleteOne().
    UserIntegrationContentModule,
    // Same queue name/connection registered by PollingModule
    // (BullModule.forRoot is called once there) - gives this module its own
    // DI token for the shared 'task-runner' Queue instance without a
    // circular import through PollingModule, which already imports us.
    BullModule.registerQueue({ name: 'task-runner' }),
  ],
  // UserIntegrationDebugController first so its debug/* routes bind ahead
  // of UserIntegrationController's :id catch-all.
  controllers: [UserIntegrationDebugController, UserIntegrationController],
  providers: [UserIntegrationService],
  exports: [UserIntegrationService],
})
export class UserIntegrationModule {}
