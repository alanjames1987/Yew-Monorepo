import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOkResponse } from '@nestjs/swagger';
import { HealthService } from './health.service';
import { AuthorizationGuard } from '../auth/authorization.guard';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /**
   * Full status - combines liveness/readiness with live database
   * (Postgres, Elasticsearch) checks, registered integrations, and
   * argon2-hashed secrets (never the raw values).
   */
  @Get('status')
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({
    description: 'Full application status',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'healthy' },
        live: { type: 'boolean', example: true },
        ready: { type: 'boolean', example: true },
        timestamp: { type: 'string', example: '2025-10-28T10:00:00.000Z' },
        uptime: { type: 'number', example: 123.68 },
        version: { type: 'string', example: '2026.10.22.0' },
        databases: {
          type: 'object',
          properties: {
            count: { type: 'number', example: 2 },
            databases: {
              type: 'array',
              items: { type: 'object' },
            },
          },
        },
        integrations: {
          type: 'object',
          properties: {
            registeredCount: { type: 'number', example: 7 },
            integrations: {
              type: 'array',
              items: { type: 'object' },
            },
          },
        },
        secrets: { type: 'object' },
      },
    },
  })
  async getStatus() {
    return this.healthService.getFullStatus();
  }

  /**
   * Detailed health check - Full system health
   * Returns detailed information about all components
   */
  @Get()
  @ApiOkResponse({
    description: 'Detailed health information',
  })
  async getHealth() {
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
