import {
  Controller,
  Get,
  NotFoundException,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';

import { ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';
import { SearchSummaryService } from './search-summary.service';
import { SearchAgentService } from './search-agent.service';

import { RagConfigNotFoundError } from '../rag-config/rag-config.error';
import { AgentConfigNotFoundError } from '../agent-config/agent-config.error';

import {
  SearchReadManyQueryDTO,
  SearchSummaryQueryDTO,
  AgentSearchQueryDTO,
} from './dto/request.dto';
import { SearchReadManyResponseDTO } from './dto/response.dto';

@ApiTags('Search')
@Controller({
  version: '1',
  path: 'search',
})
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly searchQueryService: SearchQueryService,
    private readonly searchSummaryService: SearchSummaryService,
    private readonly searchAgentService: SearchAgentService,
  ) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: SearchReadManyQueryDTO })
  @ApiOkResponse({ type: SearchReadManyResponseDTO })
  async search(
    @Req() req: BaseRequest,
    @Query() query: SearchReadManyQueryDTO,
  ): Promise<SearchReadManyResponseDTO> {
    // Record the search query for analytics
    await this.searchQueryService.createOne({
      userId: req.user.id,
      query: {
        q: query.q,
        inIds: query.inIds,
        ninIds: query.ninIds,
        sortKey: query.sortKey,
        sortValue: query.sortValue,
        createdAtFrom: query.createdAtFrom,
        createdAtTo: query.createdAtTo,
        updatedAtFrom: query.updatedAtFrom,
        updatedAtTo: query.updatedAtTo,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        inEngines: query.inEngines,
        ninEngines: query.ninEngines,
        embeddingConfigIds: query.embeddingConfigIds,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
    });

    const { total, results, debug } = await this.searchService.search(
      req.user.id,
      {
        q: query.q,
        inIds: query.inIds,
        ninIds: query.ninIds,
        sortKey: query.sortKey,
        sortValue: query.sortValue,
        createdAtFrom: query.createdAtFrom,
        createdAtTo: query.createdAtTo,
        updatedAtFrom: query.updatedAtFrom,
        updatedAtTo: query.updatedAtTo,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        inEngines: query.inEngines,
        ninEngines: query.ninEngines,
        embeddingConfigIds: query.embeddingConfigIds,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
    );

    return new SearchReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
      debug,
    });
  }

  // Same search as GET /search, summarized by the rag_config's model and
  // streamed back as it's generated rather than waiting for the whole
  // thing - see the AgentSearchQueryDTO route below for the same SSE
  // relay shape. Not recorded in search analytics - the frontend calls
  // this alongside GET /search (or after it), which already records the
  // query. A skipped or failed summary still ends with a 'done' event;
  // see its status. Trello card UI3QRycB.
  @Get('summary')
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: SearchSummaryQueryDTO })
  async summary(
    @Req() req: BaseRequest,
    @Query() query: SearchSummaryQueryDTO,
    @Res() res: Response,
  ): Promise<void> {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const onChunk = (text: string): void => {
      res.write(`data: ${JSON.stringify({ type: 'chunk', text })}\n\n`);
    };

    try {
      const result = await this.searchSummaryService.summarize(
        req.user.id,
        {
          ragConfigId: query.ragConfigId,
          q: query.q,
          sortKey: query.sortKey,
          sortValue: query.sortValue,
          createdAtFrom: query.createdAtFrom,
          createdAtTo: query.createdAtTo,
          inUserIntegrationIds: query.inUserIntegrationIds,
          ninUserIntegrationIds: query.ninUserIntegrationIds,
          inEngines: query.inEngines,
          ninEngines: query.ninEngines,
          embeddingConfigIds: query.embeddingConfigIds,
          skip: query.skip,
          limit: query.limit,
        },
        onChunk,
      );

      res.write(
        `data: ${JSON.stringify({ type: 'done', status: result.status, ragConfig: result.ragConfig })}\n\n`,
      );
    } catch (error) {
      // Headers are already committed as a 200 SSE stream by the time
      // any of this can throw, so a real 404 isn't possible here - a
      // typed error event is the SSE equivalent, same trade-off already
      // accepted for the GET /search/agent route below.
      const message =
        error instanceof RagConfigNotFoundError
          ? error.message
          : 'search_summary_failed';
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
    } finally {
      res.end();
    }
  }

  // The frontend never talks to the agent service directly - this is the
  // only path to it, and it's a full relay: the agent's own SSE events
  // (status/completion) are piped straight through to the caller,
  // unmodified, chunk by chunk. See Trello card uiO3yWuw for the full
  // design history.
  @Get('agent')
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: AgentSearchQueryDTO })
  async agent(
    @Req() req: BaseRequest,
    @Query() query: AgentSearchQueryDTO,
    @Res() res: Response,
  ): Promise<void> {
    let upstream: globalThis.Response;
    try {
      upstream = await this.searchAgentService.run({
        userId: req.user.id,
        requestId: req.requestId,
        cookie: req.headers.cookie || '',
        agentConfigId: query.agentConfigId,
        q: query.q,
        inIds: query.inIds,
        ninIds: query.ninIds,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        embeddingConfigId: query.embeddingConfigId,
      });
    } catch (error) {
      if (error instanceof AgentConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'agent_service_unavailable' });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const reader = upstream.body.getReader();
    req.on('close', () => reader.cancel().catch(() => undefined));

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  }
}
