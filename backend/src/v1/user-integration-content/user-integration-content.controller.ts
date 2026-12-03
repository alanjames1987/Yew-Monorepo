import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationContentService } from './user-integration-content.service';

import { UserIntegrationContentNotFoundError } from './user-integration-content.error';

import { UserIntegrationContentReadManyQueryDTO } from './dto/request.dto';

import {
  UserIntegrationContentReadManyResponseDTO,
  UserIntegrationContentReadOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

@ApiTags('User Integration Content')
@HasGrantResource('userIntegrationContent')
@Controller({
  version: '1',
  path: 'user-integration-content',
})
export class UserIntegrationContentController {
  constructor(
    private readonly userIntegrationContentService: UserIntegrationContentService,
  ) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: UserIntegrationContentReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationContentReadManyQueryDTO,
  ): Promise<UserIntegrationContentReadManyResponseDTO> {
    const { total, results } =
      await this.userIntegrationContentService.readMany({
        caller: callerOf(req),
        inUserIds: query.inUserIds,
        ninUserIds: query.ninUserIds,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        inIntegrationDomains: query.inIntegrationDomains,
        ninIntegrationDomains: query.ninIntegrationDomains,
        inExternalIds: query.inExternalIds,
        ninExternalIds: query.ninExternalIds,
        inIds: query.inIds,
        ninIds: query.ninIds,
        skip: query.skip,
        limit: query.limit,
        sortKey: query.sortKey,
        sortValue: query.sortValue,
        createdAtFrom: query.createdAtFrom,
        createdAtTo: query.createdAtTo,
        updatedAtFrom: query.updatedAtFrom,
        updatedAtTo: query.updatedAtTo,
      });

    return new UserIntegrationContentReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'Content unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiOkResponse({ type: UserIntegrationContentReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationContentReadOneResponseDTO> {
    try {
      const result = await this.userIntegrationContentService.readOne({
        caller: callerOf(req),
        id,
      });

      return new UserIntegrationContentReadOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationContentNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
