import {
  BadRequestException,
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
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from './search.service';
import {
  SearchQueryService,
  searchInputFromQuery,
} from './search-query.service';
import { CitedSource, SearchRagService } from './search-rag.service';
import type { AgentCompletionEvent } from './search-agent.types';
import { SearchAgentService } from './search-agent.service';

import { RagConfigNotFoundError } from '../rag-config/rag-config.error';
import { RagConfigService } from '../rag-config/rag-config.service';
import { AgentConfigNotFoundError } from '../agent-config/agent-config.error';
import { AgentConfigService } from '../agent-config/agent-config.service';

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
  SearchResultsQueryDTO,
  SearchRagQueryDTO,
  AgentSearchQueryDTO,
} from './dto/request.dto';
import { SearchReadManyResponseDTO } from './dto/response.dto';
import { Caller, callerOf } from '../../common/permission/caller';

@ApiTags('Search')
@HasGrantResource('search')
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
    private readonly ragConfigService: RagConfigService,
    private readonly agentConfigService: AgentConfigService,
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

  // Runs a saved search (qpjOXRxe). POST /v1/search-query creates the search
  // and returns its id; this looks the row up and runs it with the stored q,
  // filters and configs. Paging reuses the same search. The first page-1
  // request snapshots the top 10 results on the row; later page-1 requests
  // (refresh, back button) don't write again.
  @Get('results')
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: SearchReadManyResponseDTO })
  @HasGrantAction('results')
  async results(
    @Req() req: BaseRequest,
    @Query() query: SearchResultsQueryDTO,
  ): Promise<SearchReadManyResponseDTO> {
    const searchQuery = await this.searchQueryService.readOne({
      caller: callerOf(req),
      id: query.searchQueryId,
    });
    if (!searchQuery) {
      throw new NotFoundException(
        `Search query ${query.searchQueryId} not found`,
      );
    }

    const stored = searchInputFromQuery(searchQuery.query);
    const { total, results, debug } = await this.searchService.search(
      callerOf(req),
      {
        q: stored.q,
        inIds: stored.inIds,
        ninIds: stored.ninIds,
        sortKey: stored.sortKey,
        sortValue: stored.sortValue,
        createdAtFrom: stored.createdAtFrom,
        createdAtTo: stored.createdAtTo,
        updatedAtFrom: stored.updatedAtFrom,
        updatedAtTo: stored.updatedAtTo,
        inUserIntegrationIds: stored.inUserIntegrationIds,
        ninUserIntegrationIds: stored.ninUserIntegrationIds,
        embeddingConfigId: stored.embeddingConfigId,
        rerankConfigId: stored.rerankConfigId,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
    );

    if (!query.skip) {
      await this.searchQueryService.setTopResultsIfEmpty(
        callerOf(req),
        searchQuery.id,
        results.slice(0, 10).map((result, index) => ({
          contentId: result.id,
          integrationDomain: result.integrationDomain,
          rank: index,
        })),
      );
    }

    return new SearchReadManyResponseDTO({
      query: { ...stored, skip: query.skip, limit: query.limit },
      pagination: { total },
      results,
      debug,
      searchQueryId: searchQuery.id,
    });
  }

  // The summary for a saved search (qpjOXRxe), streamed as SSE. Everything
  // comes from the search_query row - q, filters, and the rag, citation,
  // rerank and embedding configs - so a summary can't disagree with its
  // search. A search gets at most one summary: the first call generates and
  // stores it, and every later call (refresh, history, back button) replays
  // the stored one without calling the model. A search created without a
  // ragConfigId can never have a summary; a new search with one is needed.
  // Known problems before the stream starts are real HTTP errors (404/400);
  // after it starts, a typed 'error' event. A skipped or failed summary still
  // ends with a 'done' event; see its status. Trello card UI3QRycB.
  @Get('rag')
  @UseGuards(AuthorizationGuard)
  @HasGrantAction('rag')
  async rag(
    @Req() req: BaseRequest,
    @Query() query: SearchRagQueryDTO,
    @Res() res: Response,
  ): Promise<void> {
    const searchQuery = await this.searchQueryService.readOne({
      caller: callerOf(req),
      id: query.searchQueryId,
    });
    if (!searchQuery) {
      throw new NotFoundException(
        `Search query ${query.searchQueryId} not found`,
      );
    }
    const stored = searchInputFromQuery(searchQuery.query);
    if (!stored.ragConfigId) {
      throw new BadRequestException(
        'search_has_no_rag_config: this search was created without a ragConfigId, so it has no summary. Create a new search with one.',
      );
    }

    // Already generated (or being generated) for this search.
    const existing = await this.ragOutputService.readOneForSearch(
      callerOf(req),
      searchQuery.id,
    );
    if (existing) {
      this.startSse(res);
      if (existing.output === null) {
        // A claim row with no output: still generating, or the generation
        // died. Either way it isn't regenerated (one summary per search).
        res.write(
          `data: ${JSON.stringify({ type: 'error', message: 'summary_unavailable' })}\n\n`,
        );
        res.end();
        return;
      }
      await this.replayStoredSummary(callerOf(req), existing, res);
      return;
    }

    // Create-first (qlzkg7F8 / 3jIf1TKP): claim the rag_output row before
    // generating, so a concurrent call for the same search loses the unique
    // index race instead of generating a second summary.
    let ragOutput: { id: string };
    try {
      ragOutput = await this.ragOutputService.claim({
        caller: callerOf(req),
        searchQueryId: searchQuery.id,
        ragConfigId: stored.ragConfigId,
      });
    } catch (error) {
      const message =
        error instanceof RagOutputAlreadyExistsError
          ? 'summary_unavailable'
          : error instanceof RagOutputSearchQueryNotFoundError
            ? error.message
            : 'search_rag_failed';
      this.startSse(res);
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
      res.end();
      return;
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
        callerOf(req),
        {
          ragConfigId: stored.ragConfigId,
          citationConfigId: stored.citationConfigId,
          q: stored.q,
          inIds: stored.inIds,
          ninIds: stored.ninIds,
          sortKey: stored.sortKey,
          sortValue: stored.sortValue,
          createdAtFrom: stored.createdAtFrom,
          createdAtTo: stored.createdAtTo,
          updatedAtFrom: stored.updatedAtFrom,
          updatedAtTo: stored.updatedAtTo,
          inUserIntegrationIds: stored.inUserIntegrationIds,
          ninUserIntegrationIds: stored.ninUserIntegrationIds,
          embeddingConfigId: stored.embeddingConfigId,
          rerankConfigId: stored.rerankConfigId,
        },
        onChunk,
      );

      // Update the claim row with the generated summary (update-last), plus
      // what a replay needs to look identical.
      await this.ragOutputService.complete(
        callerOf(req),
        ragOutput.id,
        fullText,
        {
          status: result.status,
          sources: result.sources,
        },
      );

      res.write(
        `data: ${JSON.stringify({ type: 'done', status: result.status, ragConfig: result.ragConfig, sources: result.sources })}\n\n`,
      );
    } catch (error) {
      // Headers are already committed as a 200 SSE stream by the time any of
      // this can throw, so a typed error event is the SSE equivalent. The
      // claim row is left as-is (output null): this search's summary stays
      // unavailable, and a new search is needed for another try.
      const message =
        error instanceof RagConfigNotFoundError
          ? error.message
          : 'search_rag_failed';
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
    } finally {
      res.end();
    }
  }

  // Replays a stored summary as the same events a live one sends: the whole
  // text as one chunk, then 'done' with its stored status and sources, plus
  // `stored: true` so a client can tell. The rag_config is read fresh
  // (public fields only, no apiKey); deleting a config cascades its outputs,
  // so it exists whenever its output does.
  private async replayStoredSummary(
    caller: Caller,
    stored: {
      ragConfigId: string;
      output: string | null;
      status: string | null;
      sources: CitedSource[] | null;
    },
    res: Response,
  ): Promise<void> {
    try {
      const ragConfig = await this.ragConfigService.readOneUsable(
        caller,
        stored.ragConfigId,
      );
      if (stored.output) {
        res.write(
          `data: ${JSON.stringify({ type: 'chunk', text: stored.output })}\n\n`,
        );
      }
      res.write(
        `data: ${JSON.stringify({ type: 'done', status: stored.status, ragConfig, sources: stored.sources ?? [], stored: true })}\n\n`,
      );
    } catch (error) {
      const message =
        error instanceof RagConfigNotFoundError
          ? error.message
          : 'search_rag_failed';
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
    } finally {
      res.end();
    }
  }

  // The agent answer for a saved search (qpjOXRxe). The frontend never talks
  // to the agent service directly - this is the only path to it, and it's a
  // full relay: the agent's own SSE events are piped straight through,
  // unmodified, chunk by chunk (Trello uiO3yWuw). Everything comes from the
  // search_query row (q, filters, agent/citation/embedding/rerank configs).
  // A search gets at most one agent answer: the first call runs the agent and
  // stores its final 'completion' event; later calls replay that event
  // without running the agent. A search created without an agentConfigId can
  // never have an answer; a new search with one is needed.
  @Get('agent')
  @UseGuards(AuthorizationGuard)
  @HasGrantAction('agent')
  async agent(
    @Req() req: BaseRequest,
    @Query() query: AgentSearchQueryDTO,
    @Res() res: Response,
  ): Promise<void> {
    const searchQuery = await this.searchQueryService.readOne({
      caller: callerOf(req),
      id: query.searchQueryId,
    });
    if (!searchQuery) {
      throw new NotFoundException(
        `Search query ${query.searchQueryId} not found`,
      );
    }
    const stored = searchInputFromQuery(searchQuery.query);
    if (!stored.agentConfigId) {
      throw new BadRequestException(
        'search_has_no_agent_config: this search was created without an agentConfigId, so it has no agent answer. Create a new search with one.',
      );
    }

    const existing = await this.agentOutputService.readOneForSearch(
      callerOf(req),
      searchQuery.id,
    );
    if (existing) {
      this.startSse(res);
      if (existing.output === null) {
        // A claim row with no answer: still running, or the run died. Either
        // way it isn't run again (one answer per search).
        res.write(
          `data: ${JSON.stringify({ type: 'error', message: 'agent_answer_unavailable' })}\n\n`,
        );
      } else {
        // Replay the stored completion event. Rows from before it was stored
        // only have the answer text.
        const completion = existing.completion ?? {
          outcome: 'answered',
          stepsUsed: 0,
          sources: [],
        };
        res.write(
          `data: ${JSON.stringify({ ...completion, type: 'completion', answer: existing.output, stored: true })}\n\n`,
        );
      }
      res.end();
      return;
    }

    // The config must exist and be the caller's before the claim:
    // agent_output.agent_config_id is a foreign key, so claiming against a
    // missing config would be a constraint error, not a clean 404.
    try {
      await this.agentConfigService.readOneUsable(
        callerOf(req),
        stored.agentConfigId,
      );
    } catch (error) {
      if (error instanceof AgentConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }

    // Create-first (qlzkg7F8 / 3jIf1TKP): claim the agent_output row before
    // running, so a concurrent call for the same search loses the unique
    // index race instead of running the agent twice.
    let agentOutput: { id: string };
    try {
      agentOutput = await this.agentOutputService.claim({
        caller: callerOf(req),
        searchQueryId: searchQuery.id,
        agentConfigId: stored.agentConfigId,
      });
    } catch (error) {
      const message =
        error instanceof AgentOutputAlreadyExistsError
          ? 'agent_answer_unavailable'
          : error instanceof AgentOutputSearchQueryNotFoundError
            ? error.message
            : 'search_agent_failed';
      this.startSse(res);
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
      res.end();
      return;
    }

    let upstream: globalThis.Response;
    try {
      upstream = await this.searchAgentService.run({
        caller: callerOf(req),
        requestId: req.requestId,
        // Forward whichever credential authenticated this request so the agent
        // can replay it when it calls back into the MCP endpoint: a session
        // cookie for a browser caller, or the `Authorization: Bearer <apiKey>`
        // header for an API-key caller.
        cookie: req.headers.cookie || '',
        authorization: req.headers.authorization || '',
        agentConfigId: stored.agentConfigId,
        q: stored.q,
        inIds: stored.inIds,
        ninIds: stored.ninIds,
        inUserIntegrationIds: stored.inUserIntegrationIds,
        ninUserIntegrationIds: stored.ninUserIntegrationIds,
        embeddingConfigId: stored.embeddingConfigId,
        rerankConfigId: stored.rerankConfigId,
        citationConfigId: stored.citationConfigId,
        parentSearchQueryId: searchQuery.id,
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

    // zCJkU7Fy: if the browser leaves mid-run (refresh, new search, closed
    // tab), stop relaying to it but keep reading the agent's stream to the
    // end, so its completion is still stored and reopening the search
    // replays it. Cancelling the reader here used to drop the answer while
    // the agent service kept running (and spending) anyway. Listen on res,
    // not req: a GET's req can emit 'close' as soon as its (empty) body has
    // been read.
    let clientConnected = true;
    res.on('close', () => {
      clientConnected = false;
    });
    const relay = (chunk: Uint8Array) => {
      if (clientConnected && !res.writableEnded && !res.destroyed) {
        res.write(chunk);
      }
    };

    // Tee the relayed SSE stream: every chunk is passed through to the client
    // unchanged, while a decoded copy is parsed to capture the agent's final
    // 'completion' event so it can be persisted to agent_output
    // (update-last). Parsing the copy never affects the relayed bytes.
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let finalCompletion: AgentCompletionEvent | null = null;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      relay(value);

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
            finalCompletion = event;
          }
        } catch {
          // Non-JSON / keep-alive line - ignore.
        }
      }
    }
    if (!res.writableEnded) {
      res.end();
    }

    // Persist the agent's final answer (and the whole completion event, for
    // the replay) against its claim row. requestId/timestamp belong to this
    // run's stream, not the stored answer.
    if (finalCompletion !== null) {
      const { requestId, timestamp, ...completion } = finalCompletion;
      void requestId;
      void timestamp;
      await this.agentOutputService
        .complete(
          callerOf(req),
          agentOutput.id,
          finalCompletion.answer,
          completion,
        )
        .catch(() => undefined);
    }
  }
}
