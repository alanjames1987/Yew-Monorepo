import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

const outputSchema = z.object({
  userIntegrationId: z.string(),
  integrationDomain: z.string(),
  status: z.string(),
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
    // Same note as UserIntegrationContentReadOneTool - passing `user`
    // here is what makes this ownership-scoped; readOne() without it
    // (the internal polling system's path) reads any user's row.
    const integration = await this.userIntegrationService.readOne({
      id: userIntegrationId,
      user: { id: req.user.id },
    });

    const item = {
      userIntegrationId: integration.id,
      integrationDomain: integration.integrationDomain,
      status: integration.status,
      lastSyncAt: integration.lastSyncAt?.toISOString() ?? null,
    };

    return {
      content: [
        {
          type: 'text' as const,
          text: `Fetched the ${item.integrationDomain} integration.`,
        },
      ],
      structuredContent: item,
    };
  }
}
