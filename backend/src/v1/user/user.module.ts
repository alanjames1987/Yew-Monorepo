import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { UserController } from './user.controller';

// schemas

import { UserEntity, UserSchema } from './entities/user.entity-mongo';

// services

import { UserService } from './user.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: UserEntity.name,
        schema: UserSchema,
      },
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserController],
  providers: [UserService],
  exports: [UserService],
})
export class UserModule {}
