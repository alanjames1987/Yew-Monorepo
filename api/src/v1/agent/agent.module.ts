import { Module } from '@nestjs/common';

// controllers

import { AgentController } from './agent.controller';

// services

import { AgentService } from './agent.service';

@Module({
  controllers: [AgentController],
  providers: [AgentService],
})
export class AgentModule {}
