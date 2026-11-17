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

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';
import { SearchRagService } from './search-rag.service';
import { SearchAgentService } from './search-agent.service';

import { RagConfigNotFoundError } from '../rag-config/rag-config.error';
import { AgentConfigNotFoundError } from '../agent-config/agent-config.error';

import { RagOutputService } from '../rag-output/rag-output.service';
import {
  RagOutputSearchQueryNotFoundError,
  RagOutputAlreadyExistsError,
} from '../rag-output/rag-output.error';
import { AgentOutputService } from '../agent-output/agent-output.service';
import {
  AgentOutputSearchQueryNotFoundError,
  AgentOutputAlreadyExistsError,
} from '../agent-output/agent-output.error';

import {
  SearchReadManyQueryDTO,
  SearchRagQueryDTO,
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
    private readonly searchRagService: SearchRagService,
    private readonly searchAgentService: SearchAgentService,
    private readonly ragOutputService: RagOutputService,
    private readonly agentOutputService: AgentOutputService,
  ) {}

  // Commit the response as a 200 text/event-stream. Once this runs the status
  // is locked in, so a real HTTP error code is no longer possible - errors
  // after this point are delivered as a typed SSE `error` event instead.
  private startSse(res: Response): void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: SearchReadManyResponseDTO })
  async search(
    @Req() req: BaseRequest,
    @Query() query: SearchReadManyQueryDTO,
  ): Promise<SearchReadManyResponseDTO> {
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
        embeddingConfigId: query.embeddingConfigId,
        rerankConfigId: query.rerankConfigId,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
    );

    // Record the search query (analytics + history), now that we have the
    // results so we can keep the first 10 in rank order on the row for later
    // reprocessing/correlation (ddB2QGJ2). The returned row's id is handed back
    // to the client so a follow-up rag/agent generation can link its output to
    // this exact search (qlzkg7F8 / rag_output / agent_output).
    const searchQuery = await this.searchQueryService.createOne({
      userId: req.user.id,
      source: 'api',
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
        embeddingConfigId: query.embeddingConfigId,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
      topResults: results.slice(0, 10).map((result, index) => ({
        contentId: result.id,
        integrationDomain: result.integrationDomain,
        rank: index,
      })),
    });

    return new SearchReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
      debug,
      searchQueryId: searchQuery.id,
    });
  }

  // Same search as GET /search, summarized by the rag_config's model and
  // streamed back as it's generated rather than waiting for the whole
  // thing - see the AgentSearchQueryDTO route below for the same SSE
  // relay shape. Not recorded in search analytics - the frontend calls
  // this alongside GET /search (or after it), which already records the
  // query. A skipped or failed summary still ends with a 'done' event;
  // see its status. Trello card UI3QRycB.
  @Get('rag')
  @UseGuards(AuthorizationGuard)
  async rag(
    @Req() req: BaseRequest,
    @Query() query: SearchRagQueryDTO,
    @Res() res: Response,
  ): Promise<void> {
    // Create-first (qlzkg7F8 / 3jIf1TKP): when this generation is tied to a
    // search, claim its rag_output row up front - this validates the search
    // exists and enforces one-output-per-search. The claim row (output null)
    // exists for the whole generation, so a concurrent/duplicate call for the
    // same search is rejected before anything is generated. This happens
    // before startSse so a known error is a clean typed event, nothing run.
    let ragOutput: { id: string } | null = null;
    if (query.searchQueryId) {
      try {
        ragOutput = await this.ragOutputService.claim({
          userId: req.user.id,
          searchQueryId: query.searchQueryId,
          ragConfigId: query.ragConfigId,
        });
      } catch (error) {
        const message =
          error instanceof RagOutputSearchQueryNotFoundError ||
          error instanceof RagOutputAlreadyExistsError
            ? error.message
            : 'search_rag_failed';
        this.startSse(res);
        res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
        res.end();
        return;
      }
    }

    this.startSse(res);

    // Accumulate the streamed text so the full summary can be persisted at the
    // end, independently of what's streamed chunk-by-chunk to the client.
    let fullText = '';
    const onChunk = (text: string): void => {
      fullText += text;
      res.write(`data: ${JSON.stringify({ type: 'chunk', text })}\n\n`);
    };

    try {
      const result = await this.searchRagService.summarize(
        req.user.id,
        {
          ragConfigId: query.ragConfigId,
          citationConfigId: query.citationConfigId,
          q: query.q,
          sortKey: query.sortKey,
          sortValue: query.sortValue,
          createdAtFrom: query.createdAtFrom,
          createdAtTo: query.createdAtTo,
          inUserIntegrationIds: query.inUserIntegrationIds,
          ninUserIntegrationIds: query.ninUserIntegrationIds,
          embeddingConfigId: query.embeddingConfigId,
          rerankConfigId: query.rerankConfigId,
          skip: query.skip,
          limit: query.limit,
        },
        onChunk,
      );

      // Update the claim row with the generated summary (update-last).
      if (ragOutput) {
        await this.ragOutputService.complete(ragOutput.id, fullText);
      }

      res.write(
        `data: ${JSON.stringify({ type: 'done', status: result.status, ragConfig: result.ragConfig, sources: result.sources })}\n\n`,
      );
    } catch (error) {
      // Headers are already committed as a 200 SSE stream by the time
      // any of this can throw, so a real 404 isn't possible here - a
      // typed error event is the SSE equivalent, same trade-off already
      // accepted for the GET /search/agent route below. The claim row is
      // left as-is (output null) - a refresh makes a new search (3jIf1TKP).
      const message =
        error instanceof RagConfigNotFoundError
          ? error.message
          : 'search_rag_failed';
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
  async agent(
    @Req() req: BaseRequest,
    @Query() query: AgentSearchQueryDTO,
    @Res() res: Response,
  ): Promise<void> {
    // Create-first (qlzkg7F8 / 3jIf1TKP): claim the agent_output row up front
    // when tied to a search - validates the search exists and enforces
    // one-output-per-search, so a concurrent/duplicate call is rejected.
    let agentOutput: { id: string } | null = null;
    if (query.searchQueryId) {
      try {
        agentOutput = await this.agentOutputService.claim({
          userId: req.user.id,
          searchQueryId: query.searchQueryId,
          agentConfigId: query.agentConfigId,
        });
      } catch (error) {
        const message =
          error instanceof AgentOutputSearchQueryNotFoundError ||
          error instanceof AgentOutputAlreadyExistsError
            ? error.message
            : 'search_agent_failed';
        this.startSse(res);
        res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
        res.end();
        return;
      }
    }

    let upstream: globalThis.Response;
    try {
      upstream = await this.searchAgentService.run({
        userId: req.user.id,
        requestId: req.requestId,
        // Forward whichever credential authenticated this request so the agent
        // can replay it when it calls back into the MCP endpoint: a session
        // cookie for a browser caller, or the `Authorization: Bearer <apiKey>`
        // header for an API-key caller.
        cookie: req.headers.cookie || '',
        authorization: req.headers.authorization || '',
        agentConfigId: query.agentConfigId,
        q: query.q,
        inIds: query.inIds,
        ninIds: query.ninIds,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        embeddingConfigId: query.embeddingConfigId,
        rerankConfigId: query.rerankConfigId,
        citationConfigId: query.citationConfigId,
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

    this.startSse(res);

    const reader = upstream.body.getReader();
    req.on('close', () => reader.cancel().catch(() => undefined));

    // Tee the relayed SSE stream: every chunk is passed through to the client
    // unchanged, while a decoded copy is parsed to capture the agent's final
    // answer (the 'completion' event) so it can be persisted to agent_output
    // (update-last). Parsing the copy never affects the relayed bytes.
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let finalAnswer: string | null = null;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);

      sseBuffer += decoder.decode(value, { stream: true });
      let separator: number;
      while ((separator = sseBuffer.indexOf('\n\n')) !== -1) {
        const rawEvent = sseBuffer.slice(0, separator);
        sseBuffer = sseBuffer.slice(separator + 2);
        const dataLine = rawEvent
          .split('\n')
          .find((line) => line.startsWith('data:'));
        if (!dataLine) {
          continue;
        }
        try {
          const event = JSON.parse(dataLine.slice('data:'.length).trim());
          if (
            event?.type === 'completion' &&
            typeof event.answer === 'string'
          ) {
            finalAnswer = event.answer;
          }
        } catch {
          // Non-JSON / keep-alive line - ignore.
        }
      }
    }
    res.end();

    // Persist the agent's final answer against its claim row.
    if (agentOutput && finalAnswer !== null) {
      await this.agentOutputService
        .complete(agentOutput.id, finalAnswer)
        .catch(() => undefined);
    }
  }
}
