import { Controller, UseGuards } from '@nestjs/common';

import { McpHttpControllerFor } from '@rekog/mcp-nest';

import { AuthorizationGuard } from '../common/auth/authorization.guard';

import { mcpTransport } from './mcp.strategy';

// Mounts the MCP transport as a real Nest HTTP controller so the
// experimental /mcp endpoint is protected by the exact same session-cookie
// guard the rest of the app uses (AuthorizationGuard, unmodified) - no new
// auth mechanism for this pass.
@Controller('mcp')
@UseGuards(AuthorizationGuard)
export class McpHttpController extends McpHttpControllerFor(mcpTransport) {}
