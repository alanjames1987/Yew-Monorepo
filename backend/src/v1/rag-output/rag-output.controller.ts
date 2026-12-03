import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { RagOutputService } from './rag-output.service';

import {
  RagOutputReadManyQueryDTO,
  RagOutputReadManyResponseDTO,
} from './dto/rag-output.dto';
import { callerOf } from '../../common/permission/caller';

// Read-only list of the caller's generated RAG summaries, newest first.
// Claiming (create-first) and completing (update-last) happen inline on the
// search path (see RagOutputService); this is just the list side.
@ApiTags('Rag Output')
@UseGuards(AuthorizationGuard)
@HasGrantResource('ragOutput')
@Controller({
  version: '1',
  path: 'rag-output',
})
export class RagOutputController {
  constructor(private readonly ragOutputService: RagOutputService) {}

  @Get()
  @ApiOkResponse({ type: RagOutputReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: RagOutputReadManyQueryDTO,
  ): Promise<RagOutputReadManyResponseDTO> {
    const { total, results } = await this.ragOutputService.readMany({
      caller: callerOf(req),
      skip: query.skip,
      limit: query.limit,
      inSearchQueryIds: query.inSearchQueryIds,
    });

    return new RagOutputReadManyResponseDTO({
      query,
      pagination: { total },
      results: results.map((entity) => ({
        id: entity.id,
        searchQueryId: entity.searchQueryId,
        ragConfigId: entity.ragConfigId,
        output: entity.output,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
      })),
    });
  }
}
