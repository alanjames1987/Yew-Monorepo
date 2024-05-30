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

import { ConversationService } from './conversation.service';

// DTOs

import {
  ConversationCreateOneBodyDTO,
  ConversationCreateOneResponseDTO,
} from './dto/create-one.dto';

import { ConversationReadOneResponseDTO } from './dto/read-one.dto';

import {
  ConversationReadManyQueryDTO,
  ConversationReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('Conversation')
@Controller({
  version: '1',
  path: 'conversation',
})
export class ConversationController {
  constructor(private readonly userService: ConversationService) {}

  @Post()
  @ApiBody({ type: ConversationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: ConversationCreateOneResponseDTO })
  async createOne(
    @Body() body: ConversationCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<ConversationCreateOneResponseDTO | any> {
    const result = await this.userService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new ConversationCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: ConversationReadManyQueryDTO })
  @ApiOkResponse({ type: ConversationReadManyResponseDTO })
  async readMany(
    @Query() query: ConversationReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<ConversationReadManyResponseDTO | any> {
    const { current, total, items, results } = await this.userService.readMany({
      user: req.user,
      dto: query,
    });

    return new ConversationReadManyResponseDTO({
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
  @ApiOkResponse({ type: ConversationReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<ConversationReadOneResponseDTO | any> {
    const result = await this.userService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new ConversationReadOneResponseDTO({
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
