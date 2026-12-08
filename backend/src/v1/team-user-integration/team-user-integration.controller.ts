import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UnprocessableEntityException,
  UseGuards,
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
import { BaseRequest } from '../../common/dto/requests';
import { callerOf } from '../../common/permission/caller';

import { TeamUserIntegrationService } from './team-user-integration.service';
import {
  TeamUserIntegrationAlreadyExistsError,
  TeamUserIntegrationInvalidError,
  TeamUserIntegrationNotFoundError,
} from './team-user-integration.error';
import {
  TeamUserIntegrationCreateOneBodyDTO,
  TeamUserIntegrationReadManyQueryDTO,
} from './dto/request.dto';
import {
  TeamUserIntegrationCreateOneResponseDTO,
  TeamUserIntegrationReadManyResponseDTO,
} from './dto/response.dto';

// Sharing integrations with teams (Trello 8rgMr2wW)
@ApiTags('Team User Integration')
@UseGuards(AuthorizationGuard)
@HasGrantResource('teamUserIntegration')
@Controller({
  version: '1',
  path: 'team-user-integration',
})
export class TeamUserIntegrationController {
  constructor(private readonly service: TeamUserIntegrationService) {}

  @Post()
  @ApiBody({ type: TeamUserIntegrationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: TeamUserIntegrationCreateOneResponseDTO })
  @HasGrantAction('createOne')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: TeamUserIntegrationCreateOneBodyDTO,
  ): Promise<TeamUserIntegrationCreateOneResponseDTO> {
    try {
      const result = await this.service.createOne({
        caller: callerOf(req),
        teamId: body.teamId,
        userIntegrationId: body.userIntegrationId,
      });
      return new TeamUserIntegrationCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TeamUserIntegrationInvalidError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof TeamUserIntegrationAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: TeamUserIntegrationReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: TeamUserIntegrationReadManyQueryDTO,
  ): Promise<TeamUserIntegrationReadManyResponseDTO> {
    const results = await this.service.readMany({
      caller: callerOf(req),
      teamId: query.teamId,
      userIntegrationId: query.userIntegrationId,
    });
    return new TeamUserIntegrationReadManyResponseDTO({ results });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('deleteOne')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    try {
      await this.service.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof TeamUserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
