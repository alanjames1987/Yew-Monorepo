import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { RagOutputEntity } from './entities/rag-output.entity';
import { SearchQueryEntity } from '../search/entities/search-query.entity';
import { RagConfigEntity } from '../rag-config/entities/rag-config.entity';

import { RagOutputController } from './rag-output.controller';

import { RagOutputService } from './rag-output.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RagOutputEntity,
      SearchQueryEntity,
      RagConfigEntity,
    ]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [RagOutputController],
  providers: [RagOutputService],
  exports: [RagOutputService],
})
export class RagOutputModule {}
