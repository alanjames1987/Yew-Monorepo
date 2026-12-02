import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { RagConfigEntity } from './entities/rag-config.entity';
import { RagConfigHistoryEntity } from '../rag-config-history/entities/rag-config-history.entity';

import { RagConfigController } from './rag-config.controller';
import { RagConfigHistoryController } from '../rag-config-history/rag-config-history.controller';

import { RagConfigService } from './rag-config.service';
import { RagConfigHistoryService } from '../rag-config-history/rag-config-history.service';
import { OrganizationUserModule } from '../organization-user/organization-user.module';

@Module({
  imports: [
    OrganizationUserModule,
    TypeOrmModule.forFeature([RagConfigEntity, RagConfigHistoryEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [RagConfigController, RagConfigHistoryController],
  providers: [RagConfigService, RagConfigHistoryService],
  exports: [RagConfigService, RagConfigHistoryService],
})
export class RagConfigModule {}
