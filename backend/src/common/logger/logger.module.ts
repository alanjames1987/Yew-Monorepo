import { Module, Global } from '@nestjs/common';
import { CustomLoggerService } from './logger.service';
import { ContextModule } from '../context/context.module';

@Global()
@Module({
  imports: [ContextModule],
  providers: [CustomLoggerService],
  exports: [CustomLoggerService],
})
export class LoggerModule {}
