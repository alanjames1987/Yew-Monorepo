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

import { UserIntegrationGoogleCalendarService } from './user-integration-google-calendar.service';

// DTOs

import {
  UserIntegrationGoogleCalendarReadManyQueryDTO,
  UserIntegrationGoogleCalendarReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationGoogleCalendarReadOneResponseDTO } from './dto/read-one.dto';

@ApiTags('User Integration Google Calendar')
@Controller({
  version: '1',
  path: 'user-integration-google-calendar',
})
export class UserIntegrationGoogleCalendarController {
  constructor(
    private readonly userIntegrationGoogleCalendarService: UserIntegrationGoogleCalendarService,
  ) {}

  @Get('connect')
  @ApiQuery({ type: UserIntegrationGoogleCalendarReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGoogleCalendarReadManyResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationGoogleCalendarReadManyQueryDTO,
  ): Promise<UserIntegrationGoogleCalendarReadManyResponseDTO | any> {
    const result = await this.userIntegrationGoogleCalendarService.createOne({
      user: req.user,
      dto: query,
    });

    if (!result) {
      // TODO: throw error
    }

    // TODO: redirect to a url
  }

  @Get()
  @ApiQuery({ type: UserIntegrationGoogleCalendarReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGoogleCalendarReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationGoogleCalendarReadManyQueryDTO,
  ): Promise<UserIntegrationGoogleCalendarReadManyResponseDTO | any> {
    const { current, total, items, results } =
      await this.userIntegrationGoogleCalendarService.readMany({
        user: req.user,
        dto: query,
      });

    return new UserIntegrationGoogleCalendarReadManyResponseDTO({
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
  @ApiOkResponse({ type: UserIntegrationGoogleCalendarReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<UserIntegrationGoogleCalendarReadOneResponseDTO | any> {
    const result = await this.userIntegrationGoogleCalendarService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserIntegrationGoogleCalendarReadOneResponseDTO({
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
    const result = await this.userIntegrationGoogleCalendarService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }
  }
}
