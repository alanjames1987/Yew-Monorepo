import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { ConversationMessageController } from './conversation-message.controller';

// schemas

import {
  ConversationMessageEntity,
  ConversationMessageSchema,
} from './entities/conversation-message.entity';

// services

import { ConversationMessageService } from './conversation-message.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: ConversationMessageEntity.name,
        schema: ConversationMessageSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [ConversationMessageController],
  providers: [ConversationMessageService],
})
export class ConversationMessageModule {}
