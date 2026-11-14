import { Injectable } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { buildChatModel } from '../../common/llm/build-chat-model';

import { RagConfig, RagConfigService } from '../rag-config/rag-config.service';

import { SearchReadManyInput, SearchService } from './search.service';
import { RagSummaryFailedError } from './search.error';
import { searchLogs } from './search.log';
import {
  SEARCH_SUMMARY_MAX_TOKENS,
  SEARCH_SUMMARY_TIMEOUT_MS,
  buildSearchSummarySystemPrompt,
  buildSearchSummaryUserPrompt,
  searchSummaryStatus,
} from './search-summary.prompt';

// Inputs

export interface SearchSummaryInput extends SearchReadManyInput {
  ragConfigId: string;
}

// Outputs

export interface SearchSummaryOutput {
  summary: string;
  // Human-readable, e.g. "processed from 12 results" - see
  // searchSummaryStatus(). A failed or skipped summary is still a
  // successful request; this is how the caller tells them apart.
  status: string;
  // apiKey removed
  ragConfig: RagConfig;
}

// Service
//
// Runs the same search GET /search does, then has the rag_config's model
// summarize the results. Doesn't return the results themselves - the
// frontend gets those from GET /search, called alongside this or first.

@Injectable()
export class SearchSummaryService {
  constructor(
    private readonly searchService: SearchService,
    private readonly ragConfigService: RagConfigService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  async summarize(
    userId: string,
    input: SearchSummaryInput,
    onChunk: (text: string) => void,
  ): Promise<SearchSummaryOutput> {
    const { ragConfigId, ...searchInput } = input;
    const context = {
      module: 'SearchSummaryService',
      method: 'summarize',
      ...this.contextService.getLoggingContext(),
      userId,
      ragConfigId,
    };

    // Throws RagConfigNotFoundError (-> 404) before any search runs
    const ragConfig = await this.ragConfigService.readOneWithCredentialsForUser(
      userId,
      ragConfigId,
    );
    const { apiKey, ...publicRagConfig } = ragConfig;

    this.logger.logWithContext(
      searchLogs.summaryStarting.replace({ ragConfigId, query: input.q }),
      context,
    );

    // Summary-specific retrieval: the top-K most-relevant results (fused +
    // reranked), each with its best-matching passage - not the whole UI
    // result page stuffed into the model. See
    // SearchService.searchForSummary.
    const { items } = await this.searchService.searchForSummary(
      userId,
      searchInput,
    );

    if (items.length === 0) {
      this.logger.logWithContext(
        searchLogs.summarySkippedNoResults.replace({ ragConfigId }),
        context,
      );
      return {
        summary: '',
        status: searchSummaryStatus('skipped', 0),
        ragConfig: publicRagConfig,
      };
    }

    // The token budget is a backstop that can still drop the lowest-ranked
    // passages, so the status counts what the model was actually given.
    const { prompt, includedCount, droppedCount } =
      buildSearchSummaryUserPrompt(input.q, items);

    if (droppedCount > 0) {
      this.logger.logWithContext(
        searchLogs.summaryContextTrimmed.replace({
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
        searchLogs.summaryComplete.replace({
          ragConfigId,
          count: includedCount,
        }),
        context,
      );

      return {
        summary,
        status: searchSummaryStatus('processed', includedCount),
        ragConfig: publicRagConfig,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failure = new RagSummaryFailedError(ragConfigId, reason);
      this.logger.errorWithContext(
        searchLogs.summaryFailed.replace({ error: failure.message }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );

      return {
        summary: '',
        status: searchSummaryStatus('failed', includedCount),
        ragConfig: publicRagConfig,
      };
    }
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
      { maxTokens: SEARCH_SUMMARY_MAX_TOKENS, maxRetries: 1 },
    );

    const stream = await model.stream(
      [
        new SystemMessage(buildSearchSummarySystemPrompt(ragConfig.prompt)),
        new HumanMessage(prompt),
      ],
      { signal: AbortSignal.timeout(SEARCH_SUMMARY_TIMEOUT_MS) },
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
      .map((part: any) =>
        typeof part === 'string' ? part : (part?.text ?? ''),
      )
      .join('');
  }
  return '';
}
