import {
  Controller,
  Get,
  NotFoundException,
  Body,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { SearchQueryService } from './search-query.service';
import { SearchQueryEntity } from './entities/search-query.entity';

import {
  SearchQueryCreateOneBodyDTO,
  SearchQueryCreateOneResponseDTO,
  SearchQueryReadManyQueryDTO,
  SearchQueryReadManyResponseDTO,
  SearchQueryReadOneResponseDTO,
  SearchQueryResult,
} from './dto/search-query.dto';
import { callerOf } from '../../common/permission/caller';

// A search is a saved record (qpjOXRxe): POST creates it and starts the chain
// (results, summary and agent then run by its id, see SearchController); the
// list and detail routes back the Search History page. The detail route
// lets #/search-query?id=... restore an open item on a hard refresh (mR5ZwVFt).
@ApiTags('Search Query')
@UseGuards(AuthorizationGuard)
// Saving a search to your own history needs no grant; reading history does
@HasGrantResource('searchQuery', { exclude: ['createOne'] })
@Controller({
  version: '1',
  path: 'search-query',
})
export class SearchQueryController {
  constructor(private readonly searchQueryService: SearchQueryService) {}

  // Starts the search chain (qpjOXRxe): saves the search without running it
  // and returns its id at once, so results, summary and agent can all start
  // in parallel against the same id.
  @Post()
  @ApiCreatedResponse({ type: SearchQueryCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: SearchQueryCreateOneBodyDTO,
  ): Promise<SearchQueryCreateOneResponseDTO> {
    const entity = await this.searchQueryService.createOne({
      caller: callerOf(req),
      source: 'api',
      ipAddress: req.ip ?? null,
      query: {
        q: body.q,
        inIds: body.inIds,
        ninIds: body.ninIds,
        sortKey: body.sortKey,
        sortValue: body.sortValue,
        createdAtFrom: body.createdAtFrom,
        createdAtTo: body.createdAtTo,
        updatedAtFrom: body.updatedAtFrom,
        updatedAtTo: body.updatedAtTo,
        inUserIntegrationIds: body.inUserIntegrationIds,
        ninUserIntegrationIds: body.ninUserIntegrationIds,
        embeddingConfigId: body.embeddingConfigId,
        rerankConfigId: body.rerankConfigId,
        ragConfigId: body.ragConfigId,
        agentConfigId: body.agentConfigId,
        citationConfigId: body.citationConfigId,
      },
    });

    return new SearchQueryCreateOneResponseDTO({
      result: this.toResult(entity),
    });
  }

  @Get()
  @ApiOkResponse({ type: SearchQueryReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: SearchQueryReadManyQueryDTO,
  ): Promise<SearchQueryReadManyResponseDTO> {
    const { total, results } = await this.searchQueryService.readMany({
      caller: callerOf(req),
      skip: query.skip,
      limit: query.limit,
      inSources: query.inSources,
      ninSources: query.ninSources,
      userId: query.userId,
    });

    return new SearchQueryReadManyResponseDTO({
      query,
      pagination: { total },
      results: results.map((entity) => this.toResult(entity)),
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: SearchQueryReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SearchQueryReadOneResponseDTO> {
    const entity = await this.searchQueryService.readOne({
      caller: callerOf(req),
      id,
    });
    if (!entity) {
      throw new NotFoundException(`Search query ${id} not found`);
    }

    return new SearchQueryReadOneResponseDTO({
      result: this.toResult(entity),
    });
  }

  private toResult(entity: SearchQueryEntity): SearchQueryResult {
    return {
      id: entity.id,
      query: entity.query,
      source: entity.source,
      parentSearchQueryId: entity.parentSearchQueryId,
      ipAddress: entity.ipAddress,
      createdAt: entity.createdAt,
    };
  }
}
