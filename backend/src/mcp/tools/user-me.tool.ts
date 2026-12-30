import { z } from 'zod';
import { DataSource } from 'typeorm';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';

import { BaseRequest } from '../../common/dto/requests';

import { mcpToolResult } from '../mcp-tool-result';

const outputSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  // The organization this connection works in (Trello ejNdM3Ei)
  organizationId: z.string().nullable(),
  organizationName: z.string().nullable(),
});

@McpController()
export class UserMeTool {
  constructor(private readonly dataSource: DataSource) {}

  @Tool({
    name: 'user.me',
    description:
      'Get the name and email of the currently authenticated user, so ' +
      'you can address them by name, and the organization this ' +
      'connection searches in.',
    outputSchema,
  })
  // AuthorizationGuard already resolves the full User domain object and
  // attaches it as req.user before this ever runs - no service call
  // needed here, unlike the other tools.
  async me(@McpRawRequest() req: BaseRequest) {
    const organizationId = req.caller?.organizationId ?? null;
    const [organization]: { name: string }[] = organizationId
      ? await this.dataSource.query(
          'SELECT name FROM organization WHERE id = $1',
          [organizationId],
        )
      : [];
    const item = {
      userId: req.user.id,
      name: req.user.name,
      email: req.user.email,
      organizationId,
      organizationName: organization?.name ?? null,
    };

    return mcpToolResult(
      item,
      item.organizationName
        ? `You are talking to ${item.name}, in ${item.organizationName}.`
        : `You are talking to ${item.name}.`,
    );
  }
}
