import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { EmbeddingConfigModule } from '../embedding-config/embedding-config.module';
import { RagConfigModule } from '../rag-config/rag-config.module';
import { AgentConfigModule } from '../agent-config/agent-config.module';
import { RerankConfigModule } from '../rerank-config/rerank-config.module';
import { CitationConfigModule } from '../citation-config/citation-config.module';

import { UserSettingEntity } from './entities/user-setting.entity';

import { UserSettingController } from './user-setting.controller';

import { UserSettingService } from './user-setting.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserSettingEntity]),
    forwardRef(() => AuthorizationModule),
    // The config modules are imported for their services' ownership-checked
    // readOne, used to validate a default points at a config the user owns.
    EmbeddingConfigModule,
    RagConfigModule,
    AgentConfigModule,
    RerankConfigModule,
    CitationConfigModule,
  ],
  controllers: [UserSettingController],
  providers: [UserSettingService],
  exports: [UserSettingService],
})
export class UserSettingModule {}
