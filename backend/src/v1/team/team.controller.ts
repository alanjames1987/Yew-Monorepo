import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  ConflictException,
  NotFoundException,
  Req,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';

import { TeamDefaultDeleteError, TeamNotFoundError } from './team.error';
import { OrganizationNotFoundError } from '../organization/organization.error';

import { TeamService } from './team.service';

import {
  TeamCreateOneBodyDTO,
  TeamReadManyQueryDTO,
  TeamUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  TeamCreateOneResponseDTO,
  TeamReadManyResponseDTO,
  TeamReadOneResponseDTO,
  TeamUpdateOneResponseDTO,
} from './dto/response.dto';
import { BaseRequest } from '../../common/dto/requests';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';

// Grants decide which actions can be called (the guard), and the service's
// permission recipe decides which organizations they reach: only rows in an
// organization where the caller holds the grant are found (Trello RF4uCiqn).
@ApiTags('Team')
@UseGuards(AuthorizationGuard)
@HasGrantResource('team')
@Controller({
  version: '1',
  path: 'team',
})
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Post()
  @ApiBody({ type: TeamCreateOneBodyDTO })
  @ApiCreatedResponse({ type: TeamCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: TeamCreateOneBodyDTO,
  ): Promise<TeamCreateOneResponseDTO> {
    try {
      const result = await this.teamService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        ...body,
      });

      return new TeamCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: TeamReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: TeamReadManyQueryDTO,
  ): Promise<TeamReadManyResponseDTO> {
    const { total, results } = await this.teamService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new TeamReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: TeamReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamReadOneResponseDTO> {
    try {
      const result = await this.teamService.readOne(callerOf(req), id);

      return new TeamReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: TeamUpdateOneBodyDTO })
  @ApiOkResponse({ type: TeamUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TeamUpdateOneBodyDTO,
  ): Promise<TeamUpdateOneResponseDTO> {
    try {
      const result = await this.teamService.updateOne({
        caller: callerOf(req),
        id,
        name: body.name,
      });

      return new TeamUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    try {
      await this.teamService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof TeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof TeamDefaultDeleteError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }
}
