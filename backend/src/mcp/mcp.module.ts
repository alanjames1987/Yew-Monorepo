import { Module, forwardRef } from '@nestjs/common';

import { MCP_STRATEGY } from '@rekog/mcp-nest';

import { AuthorizationModule } from '../common/auth/authorization.module';
import { SearchModule } from '../v1/search/search.module';
import { UserIntegrationContentModule } from '../v1/user-integration-content/user-integration-content.module';
import { UserIntegrationModule } from '../v1/user-integration/user-integration.module';

import { McpHttpController } from './mcp-http.controller';
import { HealthTool } from './tools/health.tool';
import { SearchTool } from './tools/search.tool';
import { UserIntegrationContentReadOneTool } from './tools/user-integration-content-read-one.tool';
import { UserIntegrationReadOneTool } from './tools/user-integration-read-one.tool';
import { UserMeTool } from './tools/user-me.tool';
import { mcpStrategy } from './mcp.strategy';

@Module({
  imports: [
    forwardRef(() => AuthorizationModule),
    SearchModule,
    UserIntegrationContentModule,
    UserIntegrationModule,
  ],
  controllers: [
    McpHttpController,
    HealthTool,
    SearchTool,
    UserIntegrationContentReadOneTool,
    UserIntegrationReadOneTool,
    UserMeTool,
  ],
  providers: [{ provide: MCP_STRATEGY, useValue: mcpStrategy }],
})
export class McpModule {}
