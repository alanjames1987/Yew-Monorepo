import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';

const outputSchema = z.object({
  userIntegrationContentId: z.string(),
  title: z.string(),
  body: z.string(),
  source: z.string(),
  metadata: z.record(z.string(), z.any()),
  integrationDomain: z.string(),
  userIntegrationId: z.string(),
  externalTimestamp: z.string().nullable(),
});

@McpController()
export class UserIntegrationContentReadOneTool {
  constructor(
    private readonly userIntegrationContentService: UserIntegrationContentService,
  ) {}

  @Tool({
    name: 'userIntegrationContent.readOne',
    description:
      'Fetch the full record for one piece of indexed content, by the ' +
      'userIntegrationContentId returned in a prior search result.',
    parameters: z.object({
      userIntegrationContentId: z
        .string()
        .describe(
          'The userIntegrationContentId of the record to fetch, from a ' +
            "prior call to the search tool's results.",
        ),
    }),
    outputSchema,
  })
  async readOne(
    @Payload()
    { userIntegrationContentId }: { userIntegrationContentId: string },
    @McpRawRequest() req: BaseRequest,
  ) {
    // Passing `user` explicitly here is load-bearing, not incidental -
    // UserIntegrationContentService.readOne() only scopes the lookup by
    // userId when a user is given at all; omitting it (as the internal
    // polling system does) skips ownership filtering entirely.
    const content = await this.userIntegrationContentService.readOne({
      id: userIntegrationContentId,
      user: { id: req.user.id },
    });

    const item = {
      userIntegrationContentId: content.id,
      title: content.content?.title ?? '',
      body: content.content?.body ?? '',
      source: content.content?.source ?? '',
      metadata: content.content?.metadata ?? {},
      integrationDomain: content.integrationDomain,
      userIntegrationId: content.userIntegrationId,
      externalTimestamp: content.externalTimestamp?.toISOString() ?? null,
    };

    return {
      content: [
        {
          type: 'text' as const,
          text: `Fetched "${item.title}".`,
        },
      ],
      structuredContent: item,
    };
  }
}
