import { Module, forwardRef } from '@nestjs/common';

import { MCP_STRATEGY } from '@rekog/mcp-nest';

import { AuthorizationModule } from '../common/auth/authorization.module';

import { McpHttpController } from './mcp-http.controller';
import { HealthTool } from './tools/health.tool';
import { mcpStrategy } from './mcp.strategy';

@Module({
  imports: [forwardRef(() => AuthorizationModule)],
  controllers: [McpHttpController, HealthTool],
  providers: [{ provide: MCP_STRATEGY, useValue: mcpStrategy }],
})
export class McpModule {}
