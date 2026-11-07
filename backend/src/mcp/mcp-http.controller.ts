import { Controller, UseGuards } from '@nestjs/common';

import { McpHttpControllerFor } from '@rekog/mcp-nest';

import { McpAuthorizationGuard } from './mcp-authorization.guard';

import { mcpTransport } from './mcp.strategy';

// Mounts the MCP transport as a real Nest HTTP controller, protected by
// McpAuthorizationGuard - accepts either the existing session cookie or an
// OAuth bearer token (see plans/mcp-oauth-authorization.md), so both the
// pre-existing session-based access and the new OAuth flow work.
@Controller('mcp')
@UseGuards(McpAuthorizationGuard)
export class McpHttpController extends McpHttpControllerFor(mcpTransport) {}
