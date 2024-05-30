import { Module } from '@nestjs/common';

// controllers

import { ConversationMessageController } from './conversation-message.controller';

// services

import { ConversationMessageService } from './conversation-message.service';

@Module({
  controllers: [ConversationMessageController],
  providers: [ConversationMessageService],
})
export class ConversationMessageModule {}
