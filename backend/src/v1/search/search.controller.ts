import {
  Controller,
  Get,
  NotFoundException,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';
import { SearchSummaryService } from './search-summary.service';

import { RagConfigNotFoundError } from '../rag-config/rag-config.error';

import {
  SearchReadManyQueryDTO,
  SearchSummaryQueryDTO,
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
}
