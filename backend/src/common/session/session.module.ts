import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SessionEntity } from './entities/session.entity';
import { SessionService } from './session.service';
import { SessionStore } from './session.store';

@Module({
  imports: [TypeOrmModule.forFeature([SessionEntity])],
  providers: [SessionService, SessionStore],
  exports: [SessionService, SessionStore],
})
export class SessionModule {}
