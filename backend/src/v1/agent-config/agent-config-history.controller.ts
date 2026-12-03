import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { AgentConfigHistoryService } from './agent-config-history.service';

import { AgentConfigHistoryReadManyQueryDTO } from './dto/history-request.dto';
import { AgentConfigHistoryReadManyResponseDTO } from './dto/history-response.dto';
import { callerOf } from '../../common/permission/caller';

@ApiTags('Agent Config History')
@UseGuards(AuthorizationGuard)
@HasGrantResource('agentConfig')
@Controller({
  version: '1',
  path: 'agent-config-history',
})
export class AgentConfigHistoryController {
  constructor(
    private readonly agentConfigHistoryService: AgentConfigHistoryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AgentConfigHistoryReadManyResponseDTO })
  @HasGrantAction('readOne')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: AgentConfigHistoryReadManyQueryDTO,
  ): Promise<AgentConfigHistoryReadManyResponseDTO> {
    const { total, results } = await this.agentConfigHistoryService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new AgentConfigHistoryReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }
}
