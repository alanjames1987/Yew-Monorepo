import {
  Controller,
  Get,
  Param,
  Delete,
  Query,
  Req,
  HttpCode,
  NotFoundException,
  HttpStatus,
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

// system libs

import { BaseRequest } from '../../dto/requests';

// services

import { UserIntegrationGmailService } from './user-integration-gmail.service';

// DTOs

import {
  UserIntegrationGmailReadManyQueryDTO,
  UserIntegrationGmailReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationGmailReadOneResponseDTO } from './dto/read-one.dto';

@ApiTags('User Integration Gmail')
@Controller({
  version: '1',
  path: 'user-integration-gmail',
})
export class UserIntegrationGmailController {
  constructor(
    private readonly userIntegrationGmailService: UserIntegrationGmailService,
  ) {}

  @Get('connect')
  @ApiQuery({ type: UserIntegrationGmailReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGmailReadManyResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationGmailReadManyQueryDTO,
  ): Promise<UserIntegrationGmailReadManyResponseDTO | any> {
    await this.userIntegrationGmailService.createOne({
      user: req.user,
      dto: query,
    });
    // TODO: redirect to a url
  }

  @Get()
  @ApiQuery({ type: UserIntegrationGmailReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGmailReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationGmailReadManyQueryDTO,
  ): Promise<UserIntegrationGmailReadManyResponseDTO | any> {
    const { current, total, items, results } =
      await this.userIntegrationGmailService.readMany({
        user: req.user,
        dto: query,
      });

    return new UserIntegrationGmailReadManyResponseDTO({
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
  @ApiOkResponse({ type: UserIntegrationGmailReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<UserIntegrationGmailReadOneResponseDTO | any> {
    const result = await this.userIntegrationGmailService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserIntegrationGmailReadOneResponseDTO({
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
    const result = await this.userIntegrationGmailService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }
  }
}
