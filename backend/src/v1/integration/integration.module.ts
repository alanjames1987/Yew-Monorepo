import { Module, forwardRef } from '@nestjs/common';

// modules

import { IntegrationLoaderModule } from '../../common/integration-loader/integration-loader.module';
// import { AuthorizationModule } from '../../auth/authorization.module';

// controllers

import { IntegrationController } from './integration.controller';

// services

import { IntegrationService } from './integration.service';

@Module({
  imports: [
    IntegrationLoaderModule,
    // forwardRef(() => AuthorizationModule),
  ],
  controllers: [IntegrationController],
  providers: [IntegrationService],
})
export class IntegrationModule {}
