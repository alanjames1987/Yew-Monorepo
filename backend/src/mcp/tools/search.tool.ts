import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import {
  SEARCH_SORT_KEYS,
  SearchService,
} from '../../v1/search/search.service';
import { SearchQueryService } from '../../v1/search/search-query.service';

import { SearchReadManyQueryDTO } from '../../v1/search/dto/request.dto';

const searchOutputSchema = z.object({
  items: z.array(
    z.object({
      // Named for the resource it refers to, not just "id" - the agent
      // has no type system telling it what an id belongs to, only field
      // names and descriptions, so this signals the upcoming
      // userIntegrationContent.readOne tool's key explicitly.
      userIntegrationContentId: z.string(),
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
      // Mirrors BaseReadManyQueryDTO's bounds (common/dto/requests.ts) -
      // same pagination the REST API uses. .default() rather than
      // .optional() so an omitted value comes out of parsing as a
      // concrete number, not undefined - passing an explicit `skip:
      // undefined` into SearchReadManyQueryDTO's constructor would
      // overwrite its own class-field default via Object.assign.
      skip: z
        .number()
        .int()
        .min(0)
        .default(0)
        .describe('Number of results to skip, for paging through results.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(10)
        .describe('Maximum number of results to return (1-100).'),
      sortKey: z
        .enum(SEARCH_SORT_KEYS as [string, ...string[]])
        .optional()
        .describe('Field to sort results by. Requires sortValue.'),
      sortValue: z
        .enum(['asc', 'desc'])
        .optional()
        .describe('Sort direction. Requires sortKey.'),
      inIds: z
        .array(z.string().uuid())
        .optional()
        .describe(
          'userIntegrationContentId values to restrict results to - ' +
            'from a prior search result or userIntegrationContent.readOne call.',
        ),
      ninIds: z
        .array(z.string().uuid())
        .optional()
        .describe('userIntegrationContentId values to exclude from results.'),
      updatedAtFrom: z.coerce
        .date()
        .optional()
        .describe(
          'Only include content last updated in our index on or after this date.',
        ),
      updatedAtTo: z.coerce
        .date()
        .optional()
        .describe(
          'Only include content last updated in our index on or before this date.',
        ),
    }),
    outputSchema: searchOutputSchema,
  })
  async search(
    @Payload()
    {
      q,
      skip,
      limit,
      sortKey,
      sortValue,
      inIds,
      ninIds,
      updatedAtFrom,
      updatedAtTo,
    }: {
      q: string;
      skip: number;
      limit: number;
      sortKey?: string;
      sortValue?: string;
      inIds?: string[];
      ninIds?: string[];
      updatedAtFrom?: Date;
      updatedAtTo?: Date;
    },
    @McpRawRequest() req: BaseRequest,
  ) {
    const userId = req.user.id;

    await this.searchQueryService.createOne({
      userId,
      query: {
        q,
        skip,
        limit,
        sortKey,
        sortValue,
        inIds,
        ninIds,
        updatedAtFrom,
        updatedAtTo,
        source: 'mcp',
      },
    });

    const query = new SearchReadManyQueryDTO({
      q,
      skip,
      limit,
      sortKey,
      sortValue,
      inIds,
      ninIds,
      updatedAtFrom,
      updatedAtTo,
    });

    const { total, results } = await this.searchService.search(userId, query);

    const items = results.map((result) => ({
      userIntegrationContentId: result.id,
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
