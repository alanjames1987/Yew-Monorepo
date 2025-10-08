import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { WorkspaceController } from './workspace.controller';

// schemas

import { WorkspaceEntity, WorkspaceSchema } from './entities/workspace.entity';

// services

import { WorkspaceService } from './workspace.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: WorkspaceEntity.name,
        schema: WorkspaceSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [WorkspaceController],
  providers: [WorkspaceService],
})
export class WorkspaceModule {}
