import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

const outputSchema = z.object({
  items: z.array(
    z.object({
      userIntegrationId: z.string(),
      integrationDomain: z.string(),
      status: z.string(),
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
    // Same ownership-scoping note as UserIntegrationReadOneTool - passing
    // `user` here is what restricts this to the caller's own integrations.
    const { total, results } = await this.userIntegrationService.readMany({
      user: { id: req.user.id },
      skip,
      limit,
    });

    const items = results.map((integration) => ({
      userIntegrationId: integration.id,
      integrationDomain: integration.integrationDomain,
      status: integration.status,
      lastSyncAt: integration.lastSyncAt?.toISOString() ?? null,
    }));

    return {
      content: [
        {
          type: 'text' as const,
          text: `Returned ${items.length} of ${total} integration(s).`,
        },
      ],
      structuredContent: { items, skip, limit, total },
    };
  }
}
