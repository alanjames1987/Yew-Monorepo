import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from '../../v1/search/search.service';
import { SearchQueryService } from '../../v1/search/search-query.service';

import { SearchReadManyQueryDTO } from '../../v1/search/dto/request.dto';

const searchOutputSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      snippet: z.string(),
      source: z.string(),
      integrationDomain: z.string(),
      userIntegrationId: z.string(),
      externalTimestamp: z.string().nullable(),
    }),
  ),
  skip: z.number(),
  limit: z.number(),
  total: z.number(),
});

@McpController()
export class SearchTool {
  constructor(
    private readonly searchService: SearchService,
    private readonly searchQueryService: SearchQueryService,
  ) {}

  @Tool({
    name: 'search',
    description:
      "Search the user's own indexed content across all connected integrations.",
    parameters: z.object({
      q: z
        .string()
        .min(1)
        .max(500)
        .describe(
          'The search query string to match against the content of the ' +
            "user's indexed documents across all connected integrations.",
        ),
    }),
    outputSchema: searchOutputSchema,
  })
  async search(
    @Payload() { q }: { q: string },
    @McpRawRequest() req: BaseRequest,
  ) {
    const userId = req.user.id;

    await this.searchQueryService.createOne({
      userId,
      query: { q, source: 'mcp' },
    });

    const query = new SearchReadManyQueryDTO({ q });

    const { total, results } = await this.searchService.search(userId, query);

    const items = results.map((result) => ({
      id: result.id,
      title: result.content?.title ?? '',
      snippet: result.snippet ?? '',
      source: result.content?.source ?? '',
      integrationDomain: result.integrationDomain,
      userIntegrationId: result.userIntegrationId,
      externalTimestamp: result.externalTimestamp?.toISOString() ?? null,
    }));

    return {
      content: [
        {
          type: 'text' as const,
          text: `Returned ${items.length} of ${total} result(s).`,
        },
      ],
      structuredContent: {
        items,
        skip: query.skip,
        limit: query.limit,
        total,
      },
    };
  }
}
