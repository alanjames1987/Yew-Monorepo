import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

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
  ],
  controllers: [ConversationController],
  providers: [ConversationService],
})
export class ConversationModule {}
