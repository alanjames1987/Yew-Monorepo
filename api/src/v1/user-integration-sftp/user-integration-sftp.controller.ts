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

import { UserIntegrationSFTPService } from './user-integration-sftp.service';

// DTOs

import {
  UserIntegrationSFTPCreateOneBodyDTO,
  UserIntegrationSFTPCreateOneResponseDTO,
} from './dto/create-one.dto';

import {
  UserIntegrationSFTPReadManyQueryDTO,
  UserIntegrationSFTPReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationSFTPReadOneResponseDTO } from './dto/read-one.dto';

@ApiTags('User Integration SFTP')
@Controller({
  version: '1',
  path: 'user-integration-sftp',
})
export class UserIntegrationSFTPController {
  constructor(
    private readonly userIntegrationSFTPService: UserIntegrationSFTPService,
  ) {}

  @Post()
  @ApiBody({ type: UserIntegrationSFTPCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserIntegrationSFTPCreateOneResponseDTO })
  async createOne(
    @Body() body: UserIntegrationSFTPCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<UserIntegrationSFTPCreateOneResponseDTO | any> {
    const result = await this.userIntegrationSFTPService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new UserIntegrationSFTPCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: UserIntegrationSFTPReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationSFTPReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationSFTPReadManyQueryDTO,
  ): Promise<UserIntegrationSFTPReadManyResponseDTO | any> {
    const { current, total, items, results } =
      await this.userIntegrationSFTPService.readMany({
        user: req.user,
        dto: query,
      });

    return new UserIntegrationSFTPReadManyResponseDTO({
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
  @ApiOkResponse({ type: UserIntegrationSFTPReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<UserIntegrationSFTPReadOneResponseDTO | any> {
    const result = await this.userIntegrationSFTPService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserIntegrationSFTPReadOneResponseDTO({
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
    const result = await this.userIntegrationSFTPService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }
  }
}
