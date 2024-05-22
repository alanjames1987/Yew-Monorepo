import { Module } from '@nestjs/common';

// controllers

import { UserController } from './user.controller';

// services

import { UserService } from './user.service';

@Module({
  controllers: [UserController],
  providers: [UserService],
})
export class UserModule {}
