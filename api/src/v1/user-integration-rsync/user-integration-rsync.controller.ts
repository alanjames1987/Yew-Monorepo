import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Req,
  HttpCode,
  NotFoundException,
  HttpStatus,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

// system libs

import { BaseRequest } from '../../dto/requests';

// services

import { UserIntegrationRsyncService } from './user-integration-rsync.service';

// DTOs

import {
  UserIntegrationRsyncCreateOneBodyDTO,
  UserIntegrationRsyncCreateOneResponseDTO,
} from './dto/create-one.dto';

import {
  UserIntegrationRsyncReadManyQueryDTO,
  UserIntegrationRsyncReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationRsyncReadOneResponseDTO } from './dto/read-one.dto';

@ApiTags('User Integration Rsync')
@Controller({
  version: '1',
  path: 'user-integration-rsync',
})
export class UserIntegrationRsyncController {
  constructor(
    private readonly userIntegrationRsyncService: UserIntegrationRsyncService,
  ) {}

  @Post()
  @ApiBody({ type: UserIntegrationRsyncCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserIntegrationRsyncCreateOneResponseDTO })
  async createOne(
    @Body() body: UserIntegrationRsyncCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<UserIntegrationRsyncCreateOneResponseDTO | any> {
    const result = await this.userIntegrationRsyncService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new UserIntegrationRsyncCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: UserIntegrationRsyncReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationRsyncReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationRsyncReadManyQueryDTO,
  ): Promise<UserIntegrationRsyncReadManyResponseDTO | any> {
    const { current, total, items, results } =
      await this.userIntegrationRsyncService.readMany({
        user: req.user,
        dto: query,
      });

    return new UserIntegrationRsyncReadManyResponseDTO({
      query: query,
      pagination: {
        currentPage: current,
        totalPages: total,
        totalItems: items,
      },
      results: results,
    });
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: String })
  @ApiOkResponse({ type: UserIntegrationRsyncReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<UserIntegrationRsyncReadOneResponseDTO | any> {
    const result = await this.userIntegrationRsyncService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserIntegrationRsyncReadOneResponseDTO({
      result: result,
    });
  }

  @Delete(':id')
  @ApiParam({ name: 'id', type: String })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<void | any> {
    const result = await this.userIntegrationRsyncService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }
  }
}
