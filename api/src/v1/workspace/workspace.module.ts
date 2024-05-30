import { Module } from '@nestjs/common';

// controllers

import { WorkspaceController } from './workspace.controller';

// services

import { WorkspaceService } from './workspace.service';

@Module({
  controllers: [WorkspaceController],
  providers: [WorkspaceService],
})
export class WorkspaceModule {}
