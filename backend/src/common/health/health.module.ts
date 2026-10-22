import { Module, Global, forwardRef } from '@nestjs/common';
import { HealthService } from './health.service';
import { HealthController } from './health.controller';
import { AuthorizationModule } from '../auth/authorization.module';

@Global()
@Module({
  imports: [forwardRef(() => AuthorizationModule)],
  controllers: [HealthController],
  providers: [HealthService],
  exports: [HealthService],
})
export class HealthModule {}
