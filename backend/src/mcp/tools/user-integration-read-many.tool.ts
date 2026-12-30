import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

import { mcpToolResult } from '../mcp-tool-result';
import { callerOf } from '../../common/permission/caller';

const outputSchema = z.object({
  items: z.array(
    z.object({
      userIntegrationId: z.string(),
      integrationDomain: z.string(),
      syncStatus: z.string(),
      lastSyncAt: z.string().nullable(),
    }),
  ),
  skip: z.number(),
  limit: z.number(),
  total: z.number(),
});

@McpController()
export class UserIntegrationReadManyTool {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Tool({
    name: 'userIntegration.readMany',
    description:
      "List the user's connected integrations (source accounts), e.g. to " +
      'find a userIntegrationId to filter the search tool by.',
    parameters: z.object({
      // Mirrors the search tool's pagination (same bounds/defaults as
      // BaseReadManyQueryDTO) - .default() rather than .optional() for
      // the same reason noted there.
      skip: z
        .number()
        .int()
        .min(0)
        .default(0)
        .describe('Number of integrations to skip, for paging.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(10)
        .describe('Maximum number of integrations to return (1-100).'),
    }),
    outputSchema,
  })
  async readMany(
    @Payload() { skip, limit }: { skip: number; limit: number },
    @McpRawRequest() req: BaseRequest,
  ) {
    // The caller runs in the one organization this connection is for
    // (Trello ejNdM3Ei), so only integrations there are listed
    const { total, results } = await this.userIntegrationService.readMany({
      caller: callerOf(req),
      skip,
      limit,
    });

    const items = results.map((integration) => ({
      userIntegrationId: integration.id,
      integrationDomain: integration.integrationDomain,
      syncStatus: integration.syncStatus,
      lastSyncAt: integration.lastSyncAt?.toISOString() ?? null,
    }));

    return mcpToolResult(
      { items, skip, limit, total },
      `Returned ${items.length} of ${total} integration(s).`,
    );
  }
}
