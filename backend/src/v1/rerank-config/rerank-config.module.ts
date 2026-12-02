import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { RerankConfigEntity } from './entities/rerank-config.entity';

import { RerankConfigController } from './rerank-config.controller';

import { RerankConfigService } from './rerank-config.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

@Module({
  imports: [
    OrganizationUserModule,
    TypeOrmModule.forFeature([RerankConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [RerankConfigController],
  providers: [RerankConfigService],
  exports: [RerankConfigService],
})
export class RerankConfigModule {}
