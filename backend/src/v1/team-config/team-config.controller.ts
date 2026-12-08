import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Put,
  Query,
  Req,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';
import { callerOf } from '../../common/permission/caller';

import { TeamConfigService } from './team-config.service';
import {
  TeamConfigInvalidConfigError,
  TeamConfigTeamNotFoundError,
} from './team-config.error';
import {
  TeamConfigReadOneQueryDTO,
  TeamConfigUpdateOneBodyDTO,
} from './dto/request.dto';
import { TeamConfigResponseDTO } from './dto/response.dto';

// The configs a team searches with (Trello 8rgMr2wW)
@ApiTags('Team Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('teamConfig')
@Controller({
  version: '1',
  path: 'team-config',
})
export class TeamConfigController {
  constructor(private readonly teamConfigService: TeamConfigService) {}

  private rethrow(error: unknown): never {
    if (error instanceof TeamConfigTeamNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof TeamConfigInvalidConfigError) {
      throw new UnprocessableEntityException(error.message);
    }
    throw error;
  }

  @Get()
  @ApiOkResponse({ type: TeamConfigResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Query() query: TeamConfigReadOneQueryDTO,
  ): Promise<TeamConfigResponseDTO> {
    try {
      const result = await this.teamConfigService.readOne(
        callerOf(req),
        query.teamId,
      );
      return new TeamConfigResponseDTO('teamConfig.readOne', result);
    } catch (error) {
      this.rethrow(error);
    }
  }

  @Put()
  @ApiBody({ type: TeamConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: TeamConfigResponseDTO })
  @HasGrantAction('updateOne')
  async updateOne(
    @Req() req: BaseRequest,
    @Body() body: TeamConfigUpdateOneBodyDTO,
  ): Promise<TeamConfigResponseDTO> {
    try {
      const result = await this.teamConfigService.updateOne({
        caller: callerOf(req),
        ...body,
      });
      return new TeamConfigResponseDTO('teamConfig.updateOne', result);
    } catch (error) {
      this.rethrow(error);
    }
  }
}
