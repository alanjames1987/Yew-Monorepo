import { Injectable } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { buildChatModel } from '../../common/llm/build-chat-model';
import {
  rerank,
  RERANK_SEARCH_TIMEOUT_MS,
} from '../../common/llm/build-reranker';

import { RagConfig, RagConfigService } from '../rag-config/rag-config.service';
import {
  CitationConfig,
  CitationConfigService,
} from '../citation-config/citation-config.service';
import { UserIntegrationContent } from '../user-integration-content/user-integration-content.service';

import { SearchReadManyInput, SearchService } from './search.service';
import { RagFailedError } from './search.error';
import { searchLogs } from './search.log';
import {
  SEARCH_RAG_MAX_TOKENS,
  SEARCH_RAG_TIMEOUT_MS,
  buildSearchRagSystemPrompt,
  buildSearchRagUserPrompt,
  searchRagStatus,
} from './search-rag.prompt';
import { Caller, callerLabel } from '../../common/permission/caller';

// Inputs

export interface SearchRagInput extends SearchReadManyInput {
  ragConfigId: string;
  // Optional cross-encoder config for post-hoc source attribution. When set,
  // each source the summary was built from is scored against the generated
  // summary and only those clearing the config's minConfidence are returned
  // as cited sources. Omit for no citations.
  citationConfigId?: string;
}

// Outputs

// A source whose passage cleared the citation config's minConfidence when
// scored against the generated summary - the "Sources" footer entries.
export interface CitedSource {
  id: string;
  integrationDomain: string;
  title: string | null;
  // The content's browsable source URL (content.source), same field the
  // search results link to. Null/'#' when there's no real link (an
  // "internal"-display integration like FTP) - the frontend opens the
  // content sidebar instead, exactly as it does for internal results.
  url: string | null;
  snippet: string;
  // The cross-encoder support score (absolute, ~[0,1]); above minConfidence.
  score: number;
}

export interface SearchRagOutput {
  summary: string;
  // Human-readable, e.g. "processed from 12 results" - see
  // searchRagStatus(). A failed or skipped summary is still a
  // successful request; this is how the caller tells them apart.
  status: string;
  // apiKey removed
  ragConfig: RagConfig;
  // Sources that support the summary (empty when no citationConfigId, on a
  // citation failure, or when nothing clears the cutoff). See scoreCitations.
  sources: CitedSource[];
}

// Service
//
// Runs the saved search's retrieval, then has the rag_config's model
// summarize the results. Doesn't return the results themselves - the
// frontend gets those from GET /search/results, called alongside this.

@Injectable()
export class SearchRagService {
  constructor(
    private readonly searchService: SearchService,
    private readonly ragConfigService: RagConfigService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly citationConfigService: CitationConfigService,
  ) {}

  async summarize(
    caller: Caller,
    input: SearchRagInput,
    onChunk: (text: string) => void,
  ): Promise<SearchRagOutput> {
    const { ragConfigId, citationConfigId, ...searchInput } = input;
    const context = {
      module: 'SearchRagService',
      method: 'summarize',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(caller),
      ragConfigId,
    };

    // Throws RagConfigNotFoundError (-> 404) before any search runs
    const ragConfig = await this.ragConfigService.readOneWithCredentialsForUser(
      caller,
      ragConfigId,
    );
    const { apiKey, ...publicRagConfig } = ragConfig;

    this.logger.logWithContext(
      searchLogs.ragStarting.replace({ ragConfigId, query: input.q }),
      context,
    );

    // Summary-specific retrieval: the top-K most-relevant results (fused +
    // reranked), each with its best-matching passage - not the whole UI
    // result page stuffed into the model. See
    // SearchService.searchForRag.
    const { items } = await this.searchService.searchForRag(
      caller,
      searchInput,
    );

    if (items.length === 0) {
      this.logger.logWithContext(
        searchLogs.ragSkippedNoResults.replace({ ragConfigId }),
        context,
      );
      return {
        summary: '',
        status: searchRagStatus('skipped', 0),
        ragConfig: publicRagConfig,
        sources: [],
      };
    }

    // The token budget is a backstop that can still drop the lowest-ranked
    // passages, so the status counts what the model was actually given.
    const { prompt, includedCount, droppedCount } = buildSearchRagUserPrompt(
      input.q,
      items,
    );

    if (droppedCount > 0) {
      this.logger.logWithContext(
        searchLogs.ragContextTrimmed.replace({
          dropped: droppedCount,
          total: items.length,
          count: includedCount,
        }),
        context,
      );
    }

    try {
      const summary = await this.callModel(ragConfig, prompt, onChunk);

      this.logger.logWithContext(
        searchLogs.ragComplete.replace({
          ragConfigId,
          count: includedCount,
        }),
        context,
      );

      // Post-hoc source attribution: score the sources the model actually saw
      // (the first includedCount) against the generated summary. Non-fatal -
      // a citation problem returns no sources but never breaks the summary.
      let sources: CitedSource[] = [];
      if (citationConfigId) {
        try {
          const citationConfig =
            await this.citationConfigService.readOneWithCredentialsForUser(
              caller,
              citationConfigId,
            );
          sources = await this.scoreCitations(
            summary,
            items.slice(0, includedCount),
            citationConfig,
          );
          this.logger.logWithContext(
            searchLogs.citationComplete.replace({
              citationConfigId,
              count: sources.length,
            }),
            context,
          );
        } catch (citationError) {
          this.logger.errorWithContext(
            searchLogs.citationFailed.replace({
              citationConfigId,
              error:
                citationError instanceof Error
                  ? citationError.message
                  : String(citationError),
            }),
            citationError instanceof Error
              ? citationError.stack || ''
              : String(citationError),
            context,
          );
        }
      }

      return {
        summary,
        status: searchRagStatus('processed', includedCount),
        ragConfig: publicRagConfig,
        sources,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failure = new RagFailedError(ragConfigId, reason);
      this.logger.errorWithContext(
        searchLogs.ragFailed.replace({ error: failure.message }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );

      return {
        summary: '',
        status: searchRagStatus('failed', includedCount),
        ragConfig: publicRagConfig,
        sources: [],
      };
    }
  }

  // Post-hoc citation: score each candidate source's passage against the
  // GENERATED summary with a cross-encoder (not the query - that would just
  // re-run search ranking), and keep only those at or above the config's
  // absolute minConfidence. Model-agnostic: works regardless of whether the
  // rag model cited anything. Whole-summary scoring to start; per-sentence is
  // the documented upgrade. Throws on reranker failure - the caller treats
  // that as "no citations", never a summary failure.
  private async scoreCitations(
    summary: string,
    candidates: { content: UserIntegrationContent; passage: string | null }[],
    citationConfig: CitationConfig,
  ): Promise<CitedSource[]> {
    if (!summary.trim() || candidates.length === 0) {
      return [];
    }

    const documents = candidates.map(
      (c) => c.passage || c.content.searchableText || '',
    );

    const results = await rerank(
      citationConfig.provider,
      { apiKey: citationConfig.apiKey },
      { model: citationConfig.model, baseUrl: citationConfig.baseUrl },
      summary,
      documents,
      { signal: AbortSignal.timeout(RERANK_SEARCH_TIMEOUT_MS) },
    );

    return results
      .filter((result) => result.relevanceScore >= citationConfig.minConfidence)
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .map((result) => {
        const candidate = candidates[result.index];
        if (!candidate) {
          return null;
        }
        const content = candidate.content;
        const snippet = (candidate.passage || content.searchableText || '')
          .trim()
          .slice(0, 300);
        return {
          id: content.id,
          integrationDomain: content.integrationDomain,
          title:
            (content.content?.title as string | undefined) ??
            content.content?.subject ??
            null,
          url: (content.content?.source as string | undefined) ?? null,
          snippet,
          score: result.relevanceScore,
        };
      })
      .filter((source): source is CitedSource => Boolean(source));
  }

  private async callModel(
    ragConfig: RagConfig,
    prompt: string,
    onChunk: (text: string) => void,
  ): Promise<string> {
    // Reconstruct the credentials/config objects buildChatModel() expects
    // from the flat fields (Option A - build-chat-model.ts is unchanged).
    const model = await buildChatModel(
      ragConfig.provider,
      { apiKey: ragConfig.apiKey },
      { model: ragConfig.model, baseUrl: ragConfig.baseUrl },
      { maxTokens: SEARCH_RAG_MAX_TOKENS, maxRetries: 1 },
    );

    const stream = await model.stream(
      [
        new SystemMessage(buildSearchRagSystemPrompt(ragConfig.prompt)),
        new HumanMessage(prompt),
      ],
      { signal: AbortSignal.timeout(SEARCH_RAG_TIMEOUT_MS) },
    );

    let full = '';
    for await (const chunk of stream) {
      const text = extractContentText(chunk.content);
      if (text) {
        full += text;
        onChunk(text);
      }
    }
    return full.trim();
  }
}

// Most providers stream a plain string per chunk; some stream content
// parts (e.g. Claude's thinking blocks alongside text - only the text
// parts have a `.text` field, so this naturally skips the rest).
function extractContentText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part: unknown) =>
        typeof part === 'string'
          ? part
          : ((part as { text?: string } | null)?.text ?? ''),
      )
      .join('');
  }
  return '';
}
