import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// controllers

import { UserWorkspaceController } from './user-workspace.controller';

// schemas

import {
  UserWorkspaceEntity,
  UserWorkspaceSchema,
} from './entities/user-workspace.entity';

// services

import { UserWorkspaceService } from './user-workspace.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserWorkspaceEntity.name,
        schema: UserWorkspaceSchema,
      },
    ]),
  ],
  controllers: [UserWorkspaceController],
  providers: [UserWorkspaceService],
})
export class UserWorkspaceModule {}
