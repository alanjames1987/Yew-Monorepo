import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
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

import {
  TeamUserAlreadyExistsError,
  TeamUserNotFoundError,
  TeamUserNotInOrganizationError,
} from './team-user.error';
import { TeamNotFoundError } from '../team/team.error';

import { TeamUserService } from './team-user.service';

import {
  TeamUserCreateOneBodyDTO,
  TeamUserReadManyQueryDTO,
} from './dto/request.dto';

import {
  TeamUserCreateOneResponseDTO,
  TeamUserReadManyResponseDTO,
  TeamUserReadOneResponseDTO,
} from './dto/response.dto';

// Grants decide which actions can be called, but not yet which
// organizations or teams they reach: anyone with the grant can act on any
// row here (Trello jvDLQgTu).
@ApiTags('Team User')
@UseGuards(AuthorizationGuard)
@HasGrantResource('teamUser')
@Controller({
  version: '1',
  path: 'team-user',
})
export class TeamUserController {
  constructor(private readonly teamUserService: TeamUserService) {}

  @Post()
  @ApiBody({ type: TeamUserCreateOneBodyDTO })
  @ApiCreatedResponse({ type: TeamUserCreateOneResponseDTO })
  @HasGrantAction('createOne')
  async createOne(
    @Body() body: TeamUserCreateOneBodyDTO,
  ): Promise<TeamUserCreateOneResponseDTO> {
    try {
      const result = await this.teamUserService.createOne(body);

      return new TeamUserCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TeamUserAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      if (error instanceof TeamUserNotInOrganizationError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof TeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: TeamUserReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Query() query: TeamUserReadManyQueryDTO,
  ): Promise<TeamUserReadManyResponseDTO> {
    const { total, results } = await this.teamUserService.readMany(query);

    return new TeamUserReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: TeamUserReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamUserReadOneResponseDTO> {
    try {
      const result = await this.teamUserService.readOne(id);

      return new TeamUserReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TeamUserNotFoundError) {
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
      await this.teamUserService.deleteOne(id);
    } catch (error) {
      if (error instanceof TeamUserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
