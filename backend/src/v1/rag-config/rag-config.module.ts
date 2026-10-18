import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { RagConfigEntity } from './entities/rag-config.entity';

import { RagConfigController } from './rag-config.controller';

import { RagConfigService } from './rag-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([RagConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [RagConfigController],
  providers: [RagConfigService],
  exports: [RagConfigService],
})
export class RagConfigModule {}
