import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

import { UserIntegrationContentTaskEntity } from './entities/user-integration-content-task.entity';

import { UserIntegrationContentTaskController } from './user-integration-content-task.controller';

import { UserIntegrationContentTaskService } from './user-integration-content-task.service';

// Isolated resource: the task mirror table + its read-only API. The write side
// (TaskMirrorService, which listens to Bull events) lives in PollingModule where
// the queue connection is configured and the workers run; it injects UserIntegrationContentTaskService
// from here. Keeping the data/API here and the queue coupling there means the
// API/UI refine independently of the polling internals.
@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentTaskEntity]),
    forwardRef(() => AuthorizationModule),
    OrganizationUserModule,
  ],
  controllers: [UserIntegrationContentTaskController],
  providers: [UserIntegrationContentTaskService],
  exports: [UserIntegrationContentTaskService],
})
export class UserIntegrationContentTaskModule {}
