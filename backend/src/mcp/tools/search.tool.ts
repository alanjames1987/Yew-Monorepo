import { z } from 'zod';

import { McpController, McpRawRequest, Tool } from '@rekog/mcp-nest';
import { Payload } from '@nestjs/microservices';

import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from '../../v1/search/search.service';
import { SearchQueryService } from '../../v1/search/search-query.service';

import { SearchReadManyQueryDTO } from '../../v1/search/dto/request.dto';
import { SearchReadManyResponseDTO } from '../../v1/search/dto/response.dto';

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

    const { total, results, debug } = await this.searchService.search(
      userId,
      query,
    );

    // ResponseInterceptor normally attaches these to every HTTP response
    // (src/common/dto/responses.ts) by wrapping the controller's return
    // value - it never runs here, since the MCP transport writes directly
    // to the raw response instead of returning a value through Nest's
    // interceptor pipeline. Computed by hand from the same raw-request
    // fields the interceptor itself reads.
    const requestId = req.requestId;
    const duration = new Date().getTime() - req.start.getTime();
    const timestamp = new Date();

    const response = new SearchReadManyResponseDTO({
      query,
      pagination: { total },
      results,
      debug,
      requestId,
      duration,
      timestamp,
    });

    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(response),
        },
      ],
    };
  }
}
