import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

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
  ],
  controllers: [ConversationMessageController],
  providers: [ConversationMessageService],
})
export class ConversationMessageModule {}
