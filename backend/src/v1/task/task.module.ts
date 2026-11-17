import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TaskEntity } from './entities/task.entity';

import { TaskController } from './task.controller';

import { TaskService } from './task.service';

// Isolated resource: the task mirror table + its read-only API. The write side
// (TaskMirrorService, which listens to Bull events) lives in PollingModule where
// the queue connection is configured and the workers run; it injects TaskService
// from here. Keeping the data/API here and the queue coupling there means the
// API/UI refine independently of the polling internals.
@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [TaskController],
  providers: [TaskService],
  exports: [TaskService],
})
export class TaskModule {}
