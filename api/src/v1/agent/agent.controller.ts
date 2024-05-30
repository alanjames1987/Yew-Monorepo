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

import { AgentService } from './agent.service';

// DTOs

import {
  AgentCreateOneBodyDTO,
  AgentCreateOneResponseDTO,
} from './dto/create-one.dto';

import { AgentReadOneResponseDTO } from './dto/read-one.dto';

import {
  AgentReadManyQueryDTO,
  AgentReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('Agent')
@Controller({
  version: '1',
  path: 'agent',
})
export class AgentController {
  constructor(private readonly userService: AgentService) {}

  @Post()
  @ApiBody({ type: AgentCreateOneBodyDTO })
  @ApiCreatedResponse({ type: AgentCreateOneResponseDTO })
  async createOne(
    @Body() body: AgentCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<AgentCreateOneResponseDTO | any> {
    const result = await this.userService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new AgentCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: AgentReadManyQueryDTO })
  @ApiOkResponse({ type: AgentReadManyResponseDTO })
  async readMany(
    @Query() query: AgentReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<AgentReadManyResponseDTO | any> {
    const { current, total, items, results } = await this.userService.readMany({
      user: req.user,
      dto: query,
    });

    return new AgentReadManyResponseDTO({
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
  @ApiOkResponse({ type: AgentReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<AgentReadOneResponseDTO | any> {
    const result = await this.userService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new AgentReadOneResponseDTO({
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
