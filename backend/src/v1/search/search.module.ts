import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';

// entities

import { UserIntegrationContentEntity } from '../user-integration-content/entities/user-integration-content.entity';

// controllers

import { SearchController } from './search.controller';

// services

import { SearchService } from './search.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
