import { Module, Global } from '@nestjs/common';
import { CustomMetricsService } from './metrics.service';
import { MetricsController } from './metrics.controller';
import { MetricsInterceptor } from './metrics.interceptor';

@Global()
@Module({
  controllers: [MetricsController],
  providers: [CustomMetricsService, MetricsInterceptor],
  exports: [CustomMetricsService, MetricsInterceptor],
})
export class MetricsModule {}
