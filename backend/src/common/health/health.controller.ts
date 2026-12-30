import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOkResponse } from '@nestjs/swagger';
import { HealthService } from './health.service';
import { AuthorizationGuard } from '../auth/authorization.guard';
import { FullStatusResponseDTO, HealthResponseDTO } from './dto/response.dto';
import { GrantPublic } from '../auth/grant.decorator';
import { AnyOrganization } from '../organization/organization-scope';

@ApiTags('Health')
@GrantPublic('Health checks run before anyone logs in')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /**
   * Full status - combines liveness/readiness with live database
   * (Postgres, OpenSearch) checks, registered integrations, and
   * argon2-hashed secrets (never the raw values).
   */
  @Get('status')
  @UseGuards(AuthorizationGuard)
  // About the server, not any organization
  @AnyOrganization()
  @ApiOkResponse({
    description: 'Full application status',
    type: FullStatusResponseDTO,
  })
  async getStatus(): Promise<FullStatusResponseDTO> {
    return this.healthService.getFullStatus();
  }

  /**
   * Detailed health check - Full system health
   * Returns detailed information about all components
   */
  @Get()
  @ApiOkResponse({
    description: 'Detailed health information',
    type: HealthResponseDTO,
  })
  async getHealth(): Promise<HealthResponseDTO> {
    const checks = await this.healthService.performHealthChecks();
    const allHealthy = checks.every((check) => check.healthy);

    return {
      status: allHealthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.APP_VERSION || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      memory: {
        used: process.memoryUsage().heapUsed,
        total: process.memoryUsage().heapTotal,
        external: process.memoryUsage().external,
        rss: process.memoryUsage().rss,
      },
      components: checks.map((check) => ({
        component: check.component,
        healthy: check.healthy,
        latency: check.latency,
        error: check.error,
        timestamp: check.timestamp.toISOString(),
      })),
    };
  }
}
