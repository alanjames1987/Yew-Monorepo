import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SessionModule } from '../../common/session/session.module';
import { UserModule } from '../user/user.module';
import { UserEntity } from '../user/entities/user.entity';
import { UserSessionEntity } from './entities/user-session.entity';
import { UserSessionService } from './user-session.service';
import { UserSessionController } from './user-session.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, UserSessionEntity]),
    UserModule,
    SessionModule,
  ],
  controllers: [UserSessionController],
  providers: [UserSessionService],
  exports: [UserSessionService],
})
export class UserSessionModule {}
