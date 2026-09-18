import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';

import { BaseRequest } from '../../common/dto/requests';

// First-pass experimental MCP tool: proves the transport, guard, and
// session-to-user resolution all work end to end before any real
// retrieval tool (search, getDocument) is added. Echoes back the user
// AuthorizationGuard attached to the request, so a caller can confirm it
// was actually authenticated as itself, not just that the call succeeded.
@McpController()
export class HealthTool {
  @Tool({
    name: 'health-check',
    description:
      'Checks that the Yew MCP server is reachable and authenticated.',
  })
  check(@McpRawRequest() req: BaseRequest) {
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            status: 'ok',
            userId: req.user?.id,
            userEmail: req.user?.email,
          }),
        },
      ],
    };
  }
}
