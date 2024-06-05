import { Module } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// controllers

import { SessionController } from './session.controller';

// schemas

import { SessionEntity, SessionSchema } from './entities/session.entity';

// services

import { SessionService } from './session.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: SessionEntity.name,
        schema: SessionSchema,
      },
    ]),
  ],
  controllers: [SessionController],
  providers: [SessionService],
})
export class SessionModule {}
