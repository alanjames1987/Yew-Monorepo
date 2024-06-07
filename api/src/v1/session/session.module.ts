import { Module, forwardRef } from '@nestjs/common';

import { MongooseModule } from '@nestjs/mongoose';

// modules

import { AuthorizationModule } from '../../auth/authorization.module';

// modules

import { UserModule } from '../user/user.module';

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
    forwardRef(() => AuthorizationModule),
    UserModule,
  ],
  controllers: [SessionController],
  providers: [SessionService],
})
export class SessionModule {}
