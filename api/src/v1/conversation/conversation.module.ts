import { Module } from '@nestjs/common';

// controllers

import { ConversationController } from './conversation.controller';

// services

import { ConversationService } from './conversation.service';

@Module({
  controllers: [ConversationController],
  providers: [ConversationService],
})
export class ConversationModule {}
