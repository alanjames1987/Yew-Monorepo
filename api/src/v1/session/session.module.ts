import { Module } from '@nestjs/common';

// controllers

import { SessionController } from './session.controller';

// services

import { SessionService } from './session.service';

@Module({
  controllers: [SessionController],
  providers: [SessionService],
})
export class SessionModule {}
