import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { RerankConfigEntity } from './entities/rerank-config.entity';

import { RerankConfigController } from './rerank-config.controller';

import { RerankConfigService } from './rerank-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([RerankConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [RerankConfigController],
  providers: [RerankConfigService],
  exports: [RerankConfigService],
})
export class RerankConfigModule {}
