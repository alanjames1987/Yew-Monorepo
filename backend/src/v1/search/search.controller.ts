import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from './search.service';

import { SearchReadManyQueryDTO } from './dto/request.dto';
import { SearchReadManyResponseDTO } from './dto/response.dto';

@ApiTags('Search')
@Controller({
  version: '1',
  path: 'search',
})
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: SearchReadManyQueryDTO })
  @ApiOkResponse({ type: SearchReadManyResponseDTO })
  async search(
    @Req() req: BaseRequest,
    @Query() query: SearchReadManyQueryDTO,
  ): Promise<SearchReadManyResponseDTO> {
    const { total, results } = await this.searchService.search(req.user.id, {
      q: query.q,
      createdAtFrom: query.createdAtFrom,
      createdAtTo: query.createdAtTo,
      inUserIntegrationIds: query.inUserIntegrationIds,
      ninUserIntegrationIds: query.ninUserIntegrationIds,
      skip: query.skip,
      limit: query.limit,
    });

    return new SearchReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
    });
  }
}
