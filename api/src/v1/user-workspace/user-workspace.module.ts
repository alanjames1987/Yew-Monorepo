import { Module } from '@nestjs/common';

// controllers

import { UserWorkspaceController } from './user-workspace.controller';

// services

import { UserWorkspaceService } from './user-workspace.service';

@Module({
  controllers: [UserWorkspaceController],
  providers: [UserWorkspaceService],
})
export class UserWorkspaceModule {}
