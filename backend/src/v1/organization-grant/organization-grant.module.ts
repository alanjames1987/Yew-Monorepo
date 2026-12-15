import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { OrganizationGrantEntity } from './entities/organization-grant.entity';
import { OrganizationGrantController } from './organization-grant.controller';
import { OrganizationGrantService } from './organization-grant.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrganizationGrantEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [OrganizationGrantController],
  providers: [OrganizationGrantService],
  exports: [OrganizationGrantService],
})
export class OrganizationGrantModule {}
