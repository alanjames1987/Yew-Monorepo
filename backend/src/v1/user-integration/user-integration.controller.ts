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
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';

import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from './user-integration.service';

import {
  UserIntegrationNotFoundError,
  UserIntegrationAlreadyExistsError,
} from './user-integration.error';

import {
  UserIntegrationReadManyQueryDTO,
  UserIntegrationCreateOneBodyDTO,
  UserIntegrationUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  UserIntegrationReadManyResponseDTO,
  UserIntegrationReadOneResponseDTO,
  UserIntegrationCreateOneResponseDTO,
  UserIntegrationUpdateOneResponseDTO,
} from './dto/response.dto';

@ApiTags('User Integration')
@Controller({
  version: '1',
  path: 'user-integration',
})
export class UserIntegrationController {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Post()
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: UserIntegrationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserIntegrationCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserIntegrationCreateOneBodyDTO,
  ): Promise<UserIntegrationCreateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.createOne({
        user: req.user,
        userId: body.userId,
        integrationId: body.integrationId,
        integrationDomain: body.integrationDomain,
        credentials: body.credentials,
        config: body.config,
        meta: body.meta,
        status: body.status,
      });

      return new UserIntegrationCreateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: UserIntegrationReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationReadManyQueryDTO,
  ): Promise<UserIntegrationReadManyResponseDTO> {
    const { total, results } = await this.userIntegrationService.readMany({
      user: req.user,
      userId: query.userId,
      integrationId: query.integrationId,
      status: query.status,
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

    return new UserIntegrationReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiOkResponse({ type: UserIntegrationReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationReadOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.readOne({
        user: req.user,
        id,
      });

      return new UserIntegrationReadOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({ type: UserIntegrationUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserIntegrationUpdateOneResponseDTO })
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: UserIntegrationUpdateOneBodyDTO,
  ): Promise<UserIntegrationUpdateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.updateOne({
        user: req.user,
        id,
        integrationDomain: body.integrationDomain,
        credentials: body.credentials,
        config: body.config,
        meta: body.meta,
        status: body.status,
      });

      return new UserIntegrationUpdateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.userIntegrationService.deleteOne({
        user: req.user,
        id,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
