import { Controller, Get, Header } from '@nestjs/common';
import { CustomMetricsService } from './metrics.service';

@Controller()
export class MetricsController {
  constructor(private readonly metricsService: CustomMetricsService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain')
  async getMetrics(): Promise<string> {
    const register = this.metricsService.getRegister();
    return await register.metrics();
  }
}
