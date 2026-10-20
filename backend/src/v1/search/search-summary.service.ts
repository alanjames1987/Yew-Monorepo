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
  // Credentials removed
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
    const { credentials, ...publicRagConfig } = ragConfig;

    this.logger.logWithContext(
      searchLogs.summaryStarting.replace({ ragConfigId, query: input.q }),
      context,
    );

    const { results } = await this.searchService.search(userId, {
      ...searchInput,
      // Debug output is for GET /search; the summary never returns it
      debug: false,
    });

    if (results.length === 0) {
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

    // The prompt's character budget can drop the lowest-ranked results,
    // so the status counts what the model was actually given
    const { prompt, includedCount } = buildSearchSummaryUserPrompt(
      input.q,
      results,
    );

    try {
      const summary = await this.callModel(
        ragConfig,
        credentials ?? {},
        prompt,
      );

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
    credentials: Record<string, any>,
    prompt: string,
  ): Promise<string> {
    const model = await buildChatModel(
      ragConfig.provider,
      credentials,
      ragConfig.config,
      { maxTokens: SEARCH_SUMMARY_MAX_TOKENS, maxRetries: 1 },
    );

    const response = await model.invoke(
      [
        new SystemMessage(buildSearchSummarySystemPrompt(ragConfig.prompt)),
        new HumanMessage(prompt),
      ],
      { signal: AbortSignal.timeout(SEARCH_SUMMARY_TIMEOUT_MS) },
    );

    // Most providers return a plain string; some return content parts
    if (typeof response.content === 'string') {
      return response.content.trim();
    }
    return response.content
      .map((part: any) => (typeof part === 'string' ? part : (part.text ?? '')))
      .join('')
      .trim();
  }
}
