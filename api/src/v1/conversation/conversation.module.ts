import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { ConversationController } from './conversation.controller';

// schemas

import {
  ConversationEntity,
  ConversationSchema,
} from './entities/conversation.entity';

// services

import { ConversationService } from './conversation.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: ConversationEntity.name,
        schema: ConversationSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [ConversationController],
  providers: [ConversationService],
})
export class ConversationModule {}
