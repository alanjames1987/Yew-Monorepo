import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

import { mcpToolResult } from '../mcp-tool-result';
import { callerOf } from '../../common/permission/caller';

const outputSchema = z.object({
  userIntegrationId: z.string(),
  integrationDomain: z.string(),
  syncStatus: z.string(),
  lastSyncAt: z.string().nullable(),
});

@McpController()
export class UserIntegrationReadOneTool {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Tool({
    name: 'userIntegration.readOne',
    description:
      "Fetch details about one of the user's connected integrations " +
      '(source accounts), by the userIntegrationId referenced in a prior ' +
      'search result.',
    parameters: z.object({
      userIntegrationId: z
        .string()
        .describe(
          'The userIntegrationId to fetch, from a prior call to the ' +
            "search tool's results.",
        ),
    }),
    outputSchema,
  })
  async readOne(
    @Payload() { userIntegrationId }: { userIntegrationId: string },
    @McpRawRequest() req: BaseRequest,
  ) {
    // Passing `user` scopes this to the caller's organization; readOne()
    // without it (the internal polling system's path) reads any row.
    const integration = await this.userIntegrationService.readOne({
      id: userIntegrationId,
      caller: callerOf(req),
    });

    const item = {
      userIntegrationId: integration.id,
      integrationDomain: integration.integrationDomain,
      syncStatus: integration.syncStatus,
      lastSyncAt: integration.lastSyncAt?.toISOString() ?? null,
    };

    return mcpToolResult(
      item,
      `Fetched the ${item.integrationDomain} integration.`,
    );
  }
}
