import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// controllers

import { AgentController } from './agent.controller';

// schemas

import { AgentEntity, AgentSchema } from './entities/agent.entity';

// services

import { AgentService } from './agent.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: AgentEntity.name,
        schema: AgentSchema,
      },
    ]),
  ],
  controllers: [AgentController],
  providers: [AgentService],
})
export class AgentModule {}
