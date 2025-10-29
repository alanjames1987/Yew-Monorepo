import { Module, Global } from '@nestjs/common';
import { CustomTracingService } from './tracing.service';
import { TracingInterceptor } from './tracing.interceptor';

@Global()
@Module({
  providers: [CustomTracingService, TracingInterceptor],
  exports: [CustomTracingService, TracingInterceptor],
})
export class TracingModule {}
