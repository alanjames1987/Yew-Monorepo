import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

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
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [AgentController],
  providers: [AgentService],
})
export class AgentModule {}
