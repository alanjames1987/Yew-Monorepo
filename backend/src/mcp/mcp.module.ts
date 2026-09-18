import { Module, forwardRef } from '@nestjs/common';

import { MCP_STRATEGY } from '@rekog/mcp-nest';

import { AuthorizationModule } from '../common/auth/authorization.module';
import { SearchModule } from '../v1/search/search.module';

import { McpHttpController } from './mcp-http.controller';
import { HealthTool } from './tools/health.tool';
import { SearchTool } from './tools/search.tool';
import { mcpStrategy } from './mcp.strategy';

@Module({
  imports: [forwardRef(() => AuthorizationModule), SearchModule],
  controllers: [McpHttpController, HealthTool, SearchTool],
  providers: [{ provide: MCP_STRATEGY, useValue: mcpStrategy }],
})
export class McpModule {}
