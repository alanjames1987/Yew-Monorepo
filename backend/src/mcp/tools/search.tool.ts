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
import { SearchEngine } from '../../v1/search/search.service';

import { mcpToolResult } from '../mcp-tool-result';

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
      inUserIntegrationIds: z
        .array(z.string().uuid())
        .optional()
        .describe(
          'userIntegrationId values to restrict results to - scopes the ' +
            'search to only these connected integrations (e.g. just one ' +
            "Gmail account). Look up a user's integrations via the " +
            'userIntegration.readMany tool first to get these ids.',
        ),
      ninUserIntegrationIds: z
        .array(z.string().uuid())
        .optional()
        .describe('userIntegrationId values to exclude from results.'),
      // A Date-typed schema (z.date()/z.coerce.date()) can't be
      // represented in JSON Schema - @rekog/mcp-nest calls Zod 4's
      // z.toJSONSchema() with no unrepresentable override, so it always
      // throws "Date cannot be represented in JSON Schema" the moment a
      // client calls listTools(), which builds every registered tool's
      // schema at once. ISO string in, parsed to a Date in the handler.
      updatedAtFrom: z.iso
        .datetime()
        .optional()
        .describe(
          'Only include content last updated in our index on or after ' +
            'this date (ISO 8601, e.g. 2026-01-15T00:00:00Z).',
        ),
      updatedAtTo: z.iso
        .datetime()
        .optional()
        .describe(
          'Only include content last updated in our index on or before ' +
            'this date (ISO 8601, e.g. 2026-01-15T00:00:00Z).',
        ),
      // Singular, not an array - one tool call does one vector search at
      // most. The REST endpoint's embeddingConfigIds (plural, merges
      // multiple vector searches) is a broader capability this tool
      // deliberately doesn't expose yet.
      embeddingConfigId: z
        .string()
        .uuid()
        .optional()
        .describe(
          'Embedding config id to additionally run a vector (kNN) search ' +
            'against, merged with the text search.',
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
      inUserIntegrationIds,
      ninUserIntegrationIds,
      updatedAtFrom,
      updatedAtTo,
      embeddingConfigId,
    }: {
      q: string;
      skip: number;
      limit: number;
      sortKey?: string;
      sortValue?: string;
      inIds?: string[];
      ninIds?: string[];
      inUserIntegrationIds?: string[];
      ninUserIntegrationIds?: string[];
      updatedAtFrom?: string;
      updatedAtTo?: string;
      embeddingConfigId?: string;
    },
    @McpRawRequest() req: BaseRequest,
  ) {
    const userId = req.user.id;

    // z.iso.datetime() validated these as ISO strings - the rest of the
    // pipeline (SearchQueryService, SearchReadManyQueryDTO) still wants
    // real Date objects, same as every other caller of search().
    const updatedAtFromDate = updatedAtFrom
      ? new Date(updatedAtFrom)
      : undefined;
    const updatedAtToDate = updatedAtTo ? new Date(updatedAtTo) : undefined;

    const embeddingConfigIds = embeddingConfigId
      ? [embeddingConfigId]
      : undefined;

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
        inUserIntegrationIds,
        ninUserIntegrationIds,
        updatedAtFrom: updatedAtFromDate,
        updatedAtTo: updatedAtToDate,
        embeddingConfigIds,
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
      inUserIntegrationIds,
      ninUserIntegrationIds,
      updatedAtFrom: updatedAtFromDate,
      updatedAtTo: updatedAtToDate,
      embeddingConfigIds,
      // Explicit, not left to resolveEngines()'s default - that default
      // is Postgres-only (pre-multi-engine behavior), which this tool
      // was silently falling back to, never actually exercising
      // OpenSearch at all. Same fused pair the frontend uses - see
      // search.svelte and the Trello epic (chunk-based BM25 +
      // OpenSearch collapse + RRF fusion).
      inEngines: [SearchEngine.OPENSEARCH, SearchEngine.OPENSEARCH_CHUNKS],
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

    return mcpToolResult(
      { items, skip: query.skip, limit: query.limit, total },
      `Returned ${items.length} of ${total} result(s).`,
    );
  }
}
