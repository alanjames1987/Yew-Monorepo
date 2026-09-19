import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';

import { BaseRequest } from '../../common/dto/requests';

const outputSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
});

@McpController()
export class UserMeTool {
  @Tool({
    name: 'user.me',
    description:
      'Get the name and email of the currently authenticated user, so ' +
      'you can address them by name.',
    outputSchema,
  })
  // AuthorizationGuard already resolves the full User domain object and
  // attaches it as req.user before this ever runs - no service call
  // needed here, unlike the other tools.
  async me(@McpRawRequest() req: BaseRequest) {
    const item = {
      userId: req.user.id,
      name: req.user.name,
      email: req.user.email,
    };

    return {
      content: [
        {
          type: 'text' as const,
          text: `You are talking to ${item.name}.`,
        },
      ],
      structuredContent: item,
    };
  }
}
