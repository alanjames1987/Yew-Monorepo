import { Module, Global } from '@nestjs/common';

import { IntegrationLoaderService } from './integration-loader.service';

@Global()
@Module({
  providers: [IntegrationLoaderService],
  exports: [IntegrationLoaderService],
})
export class IntegrationLoaderModule {}
