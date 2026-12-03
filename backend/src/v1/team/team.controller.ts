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

// Grants decide which actions can be called, but not yet which
// organizations or teams they reach: anyone with the grant can act on any
// row here (Trello jvDLQgTu).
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
  @HasGrantAction('createOne')
  async createOne(
    @Body() body: TeamCreateOneBodyDTO,
  ): Promise<TeamCreateOneResponseDTO> {
    try {
      const result = await this.teamService.createOne(body);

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
  @HasGrantAction('readMany')
  async readMany(
    @Query() query: TeamReadManyQueryDTO,
  ): Promise<TeamReadManyResponseDTO> {
    const { total, results } = await this.teamService.readMany(query);

    return new TeamReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: TeamReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamReadOneResponseDTO> {
    try {
      const result = await this.teamService.readOne(id);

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
  @HasGrantAction('updateOne')
  async updateOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TeamUpdateOneBodyDTO,
  ): Promise<TeamUpdateOneResponseDTO> {
    try {
      const result = await this.teamService.updateOne({ id, name: body.name });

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
  @HasGrantAction('deleteOne')
  async deleteOne(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      await this.teamService.deleteOne(id);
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
