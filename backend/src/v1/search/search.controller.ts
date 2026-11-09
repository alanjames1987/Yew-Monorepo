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
import {
  SearchReadManyResponseDTO,
  SearchSummaryResponseDTO,
} from './dto/response.dto';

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

  // Same search as GET /search, summarized by the rag_config's model.
  // Not recorded in search analytics - the frontend calls this alongside
  // GET /search (or after it), which already records the query. A
  // skipped or failed summary is still a 200; see result.status.
  @Get('summary')
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: SearchSummaryQueryDTO })
  @ApiOkResponse({ type: SearchSummaryResponseDTO })
  async summary(
    @Req() req: BaseRequest,
    @Query() query: SearchSummaryQueryDTO,
  ): Promise<SearchSummaryResponseDTO> {
    try {
      const result = await this.searchSummaryService.summarize(req.user.id, {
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
      });

      return new SearchSummaryResponseDTO({ result });
    } catch (error) {
      if (error instanceof RagConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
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
