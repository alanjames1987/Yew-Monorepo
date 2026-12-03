import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { RagConfigHistoryService } from './rag-config-history.service';

import { RagConfigHistoryReadManyQueryDTO } from './dto/request.dto';

import { RagConfigHistoryReadManyResponseDTO } from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

@ApiTags('RAG Config History')
@UseGuards(AuthorizationGuard)
@HasGrantResource('ragConfig')
@Controller({
  version: '1',
  path: 'rag-config-history',
})
export class RagConfigHistoryController {
  constructor(
    private readonly ragConfigHistoryService: RagConfigHistoryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: RagConfigHistoryReadManyResponseDTO })
  @HasGrantAction('readOne')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: RagConfigHistoryReadManyQueryDTO,
  ): Promise<RagConfigHistoryReadManyResponseDTO> {
    const { total, results } = await this.ragConfigHistoryService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new RagConfigHistoryReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }
}
