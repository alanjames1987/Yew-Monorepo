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

import { SessionService } from './session.service';

// DTOs

import {
  SessionCreateOneBodyDTO,
  SessionCreateOneResponseDTO,
} from './dto/create-one.dto';

import { SessionReadOneResponseDTO } from './dto/read-one.dto';

import {
  SessionReadManyQueryDTO,
  SessionReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('Session')
@Controller({
  version: '1',
  path: 'session',
})
export class SessionController {
  constructor(private readonly userService: SessionService) {}

  @Post()
  @ApiBody({ type: SessionCreateOneBodyDTO })
  @ApiCreatedResponse({ type: SessionCreateOneResponseDTO })
  async createOne(
    @Body() body: SessionCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<SessionCreateOneResponseDTO | any> {
    const result = await this.userService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new SessionCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: SessionReadManyQueryDTO })
  @ApiOkResponse({ type: SessionReadManyResponseDTO })
  async readMany(
    @Query() query: SessionReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<SessionReadManyResponseDTO | any> {
    const { current, total, items, results } = await this.userService.readMany({
      user: req.user,
      dto: query,
    });

    return new SessionReadManyResponseDTO({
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
  @ApiOkResponse({ type: SessionReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<SessionReadOneResponseDTO | any> {
    const result = await this.userService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new SessionReadOneResponseDTO({
      result: result,
    });
  }

  @Delete(':id')
  @ApiParam({ name: 'id', type: String })
  @HttpCode(204)
  async deleteOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<void | any> {
    const result = await this.userService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }
  }
}
