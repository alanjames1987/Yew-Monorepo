import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Put,
  Query,
  Req,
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

import { TeamGrantService } from './team-grant.service';
import { TeamGrantTeamNotFoundError } from './team-grant.error';

import {
  TeamGrantReadManyQueryDTO,
  TeamGrantUpdateManyBodyDTO,
} from './dto/request.dto';
import { TeamGrantReadManyResponseDTO } from './dto/response.dto';

// A team's permissions (Trello 8rgMr2wW): everyone on the team holds them
@ApiTags('Team Grant')
@UseGuards(AuthorizationGuard)
@HasGrantResource('teamGrant')
@Controller({
  version: '1',
  path: 'team-grant',
})
export class TeamGrantController {
  constructor(private readonly teamGrantService: TeamGrantService) {}

  @Get()
  @ApiOkResponse({ type: TeamGrantReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: TeamGrantReadManyQueryDTO,
  ): Promise<TeamGrantReadManyResponseDTO> {
    try {
      const results = await this.teamGrantService.readMany(
        callerOf(req),
        query.teamId,
      );
      return new TeamGrantReadManyResponseDTO({
        teamId: query.teamId,
        results,
        available: this.teamGrantService.available(),
      });
    } catch (error) {
      if (error instanceof TeamGrantTeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Put()
  @ApiBody({ type: TeamGrantUpdateManyBodyDTO })
  @ApiOkResponse({ type: TeamGrantReadManyResponseDTO })
  @HasGrantAction('updateMany')
  async updateMany(
    @Req() req: BaseRequest,
    @Body() body: TeamGrantUpdateManyBodyDTO,
  ): Promise<TeamGrantReadManyResponseDTO> {
    try {
      const results = await this.teamGrantService.updateMany({
        caller: callerOf(req),
        teamId: body.teamId,
        permissions: body.permissions,
      });
      return new TeamGrantReadManyResponseDTO({
        teamId: body.teamId,
        results,
        available: this.teamGrantService.available(),
      });
    } catch (error) {
      if (error instanceof TeamGrantTeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
