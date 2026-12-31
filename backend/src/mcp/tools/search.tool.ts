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

import { mcpToolResult } from '../mcp-tool-result';
import { callerOf, UserCaller } from '../../common/permission/caller';

// Header the agent sends naming the user search it is answering (qpjOXRxe).
// Must match PARENT_SEARCH_QUERY_ID_HEADER in agent/src/mcp-client.ts.
// Deliberately a header, not a tool argument: the model would otherwise have
// to copy a UUID into every call.
export const PARENT_SEARCH_QUERY_ID_HEADER =
  'x-canknowpy-parent-search-query-id';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      'Search the indexed content of the organization this connection is ' +
      'for: your own integrations there and the ones shared with your teams.',
    parameters: z.object({
      q: z
        .string()
        .min(1)
        .max(500)
        .describe(
          'The search query string to match against the indexed ' +
            'documents in the organization this connection is for.',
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
      // Singular - one tool call does one vector search, matching the REST
      // endpoint's single embeddingConfigId (see the search DTO).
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
    const caller = callerOf(req);

    // z.iso.datetime() validated these as ISO strings - the rest of the
    // pipeline (SearchQueryService, SearchReadManyQueryDTO) still wants
    // real Date objects, same as every other caller of search().
    const updatedAtFromDate = updatedAtFrom
      ? new Date(updatedAtFrom)
      : undefined;
    const updatedAtToDate = updatedAtTo ? new Date(updatedAtTo) : undefined;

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
      embeddingConfigId,
    });

    const { total, results } = await this.searchService.search(caller, query);

    const parentSearchQueryId = await this.resolveParentSearchQueryId(
      caller,
      req,
    );

    // Record the search after running it so we can keep the first 10 results
    // in rank order on the row (ddB2QGJ2), same as the REST search path.
    await this.searchQueryService.createOne({
      caller,
      source: 'mcp',
      parentSearchQueryId,
      ipAddress: req.ip ?? null,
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
        embeddingConfigId,
      },
      topResults: results.slice(0, 10).map((result, index) => ({
        contentId: result.id,
        integrationDomain: result.integrationDomain,
        rank: index,
      })),
    });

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

  // The user search an agent run is answering, from the agent's header - kept
  // only when it is a real search owned by the same user, so one user can't
  // attach their searches to another user's history. Anything else (no
  // header, malformed, someone else's, deleted) records no parent.
  private async resolveParentSearchQueryId(
    caller: UserCaller,
    req: BaseRequest,
  ): Promise<string | null> {
    const raw = req.headers?.[PARENT_SEARCH_QUERY_ID_HEADER];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
      return null;
    }
    const parent = await this.searchQueryService.readOne({
      caller,
      id: value,
    });
    // Reading it may reach other people's searches (with .others); only the
    // caller's own can be a parent
    return parent && parent.userId === caller.userId ? parent.id : null;
  }
}
