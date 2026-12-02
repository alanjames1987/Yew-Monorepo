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

// Deliberately no permission checks yet: any logged-in user can manage any
// row here. Membership grants nothing until permissions exist, and this has
// to be locked down before it does (Trello j6DdErcE).
@ApiTags('Team')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'team',
})
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Post()
  @ApiBody({ type: TeamCreateOneBodyDTO })
  @ApiCreatedResponse({ type: TeamCreateOneResponseDTO })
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
