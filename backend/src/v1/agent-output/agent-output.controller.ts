import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { AgentOutputService } from './agent-output.service';

import {
  AgentOutputReadManyQueryDTO,
  AgentOutputReadManyResponseDTO,
} from './dto/agent-output.dto';
import { callerOf } from '../../common/permission/caller';

// Read-only list of the caller's generated agent answers, newest first.
// Claiming and completing happen inline on the search flow (see the search
// controller, which injects AgentOutputService); this is just the list side.
@ApiTags('Agent Output')
@UseGuards(AuthorizationGuard)
@HasGrantResource('agentOutput')
@Controller({
  version: '1',
  path: 'agent-output',
})
export class AgentOutputController {
  constructor(private readonly agentOutputService: AgentOutputService) {}

  @Get()
  @ApiOkResponse({ type: AgentOutputReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: AgentOutputReadManyQueryDTO,
  ): Promise<AgentOutputReadManyResponseDTO> {
    const { total, results } = await this.agentOutputService.readMany({
      caller: callerOf(req),
      skip: query.skip,
      limit: query.limit,
      inSearchQueryIds: query.inSearchQueryIds,
    });

    return new AgentOutputReadManyResponseDTO({
      query,
      pagination: { total },
      results: results.map((entity) => ({
        id: entity.id,
        searchQueryId: entity.searchQueryId,
        agentConfigId: entity.agentConfigId,
        output: entity.output,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
      })),
    });
  }
}
