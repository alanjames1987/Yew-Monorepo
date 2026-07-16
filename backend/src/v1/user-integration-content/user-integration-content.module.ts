import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// modules

import { AuthorizationModule } from '../../common/auth/authorization.module';

// entities

import { UserIntegrationContentEntity } from './entities/user-integration-content.entity';

// controllers

import { UserIntegrationContentController } from './user-integration-content.controller';

// services

import { UserIntegrationContentService } from './user-integration-content.service';
import { ElasticsearchContentService } from './elasticsearch-content.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserIntegrationContentEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [UserIntegrationContentController],
  providers: [UserIntegrationContentService, ElasticsearchContentService],
  exports: [UserIntegrationContentService, ElasticsearchContentService],
})
export class UserIntegrationContentModule {}
