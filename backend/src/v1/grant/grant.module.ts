import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { GrantEntity } from './entities/grant.entity';

import { GrantController } from './grant.controller';
import { GrantManageController } from './grant-manage.controller';

import { GrantService } from './grant.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([GrantEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [GrantController, GrantManageController],
  providers: [GrantService],
  exports: [GrantService],
})
export class GrantModule {}
