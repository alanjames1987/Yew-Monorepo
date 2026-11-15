import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { CitationConfigEntity } from './entities/citation-config.entity';

import { CitationConfigController } from './citation-config.controller';

import { CitationConfigService } from './citation-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([CitationConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [CitationConfigController],
  providers: [CitationConfigService],
  exports: [CitationConfigService],
})
export class CitationConfigModule {}
