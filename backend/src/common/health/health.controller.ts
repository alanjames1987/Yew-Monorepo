// import { Controller, Get } from '@nestjs/common';
// import { ApiTags, ApiOkResponse } from '@nestjs/swagger';
// import { HealthService } from './health.service';

// @ApiTags('Health')
// @Controller('health')
// export class HealthController {
//   constructor(private readonly healthService: HealthService) {}

//   /**
//    * Liveness probe - Is the application running?
//    * Returns 200 if the application is alive (can receive requests)
//    */
//   @Get('live')
//   @ApiOkResponse({
//     description: 'Application is alive',
//     schema: {
//       type: 'object',
//       properties: {
//         status: { type: 'string', example: 'ok' },
//         timestamp: { type: 'string', example: '2025-10-28T10:00:00.000Z' },
//       },
//     },
//   })
//   getLiveness() {
//     return {
//       status: 'ok',
//       timestamp: new Date().toISOString(),
//     };
//   }

//   /**
//    * Readiness probe - Is the application ready to serve traffic?
//    * Returns 200 if all dependencies (DB, cache, etc.) are healthy
//    */
//   @Get('ready')
//   @ApiOkResponse({
//     description: 'Application is ready',
//     schema: {
//       type: 'object',
//       properties: {
//         status: { type: 'string', example: 'ok' },
//         timestamp: { type: 'string', example: '2025-10-28T10:00:00.000Z' },
//         checks: {
//           type: 'array',
//           items: {
//             type: 'object',
//             properties: {
//               component: { type: 'string', example: 'database' },
//               healthy: { type: 'boolean', example: true },
//               latency: { type: 'number', example: 0.023 },
//               timestamp: {
//                 type: 'string',
//                 example: '2025-10-28T10:00:00.000Z',
//               },
//             },
//           },
//         },
//       },
//     },
//   })
//   async getReadiness() {
//     const checks = await this.healthService.performHealthChecks();
//     const allHealthy = checks.every((check) => check.healthy);

//     return {
//       status: allHealthy ? 'ok' : 'degraded',
//       timestamp: new Date().toISOString(),
//       checks: checks.map((check) => ({
//         component: check.component,
//         healthy: check.healthy,
//         latency: check.latency,
//         error: check.error,
//         timestamp: check.timestamp.toISOString(),
//       })),
//     };
//   }

//   /**
//    * Detailed health check - Full system health
//    * Returns detailed information about all components
//    */
//   @Get()
//   @ApiOkResponse({
//     description: 'Detailed health information',
//   })
//   async getHealth() {
//     const checks = await this.healthService.performHealthChecks();
//     const allHealthy = checks.every((check) => check.healthy);

//     return {
//       status: allHealthy ? 'healthy' : 'unhealthy',
//       timestamp: new Date().toISOString(),
//       uptime: process.uptime(),
//       version: process.env.APP_VERSION || '1.0.0',
//       environment: process.env.NODE_ENV || 'development',
//       memory: {
//         used: process.memoryUsage().heapUsed,
//         total: process.memoryUsage().heapTotal,
//         external: process.memoryUsage().external,
//         rss: process.memoryUsage().rss,
//       },
//       components: checks.map((check) => ({
//         component: check.component,
//         healthy: check.healthy,
//         latency: check.latency,
//         error: check.error,
//         timestamp: check.timestamp.toISOString(),
//       })),
//     };
//   }
// }
