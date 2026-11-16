import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { IntegrationConfigEntity } from './entities/integration-config.entity';

import { IntegrationConfigController } from './integration-config.controller';

import { IntegrationConfigService } from './integration-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([IntegrationConfigEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [IntegrationConfigController],
  providers: [IntegrationConfigService],
  exports: [IntegrationConfigService],
})
export class IntegrationConfigModule {}
