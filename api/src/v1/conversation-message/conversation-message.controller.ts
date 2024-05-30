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

import { ConversationMessageService } from './conversation-message.service';

// DTOs

import {
  ConversationMessageCreateOneBodyDTO,
  ConversationMessageCreateOneResponseDTO,
} from './dto/create-one.dto';

import { ConversationMessageReadOneResponseDTO } from './dto/read-one.dto';

import {
  ConversationMessageReadManyQueryDTO,
  ConversationMessageReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('ConversationMessage')
@Controller({
  version: '1',
  path: 'conversation-message',
})
export class ConversationMessageController {
  constructor(private readonly userService: ConversationMessageService) {}

  @Post()
  @ApiBody({ type: ConversationMessageCreateOneBodyDTO })
  @ApiCreatedResponse({ type: ConversationMessageCreateOneResponseDTO })
  async createOne(
    @Body() body: ConversationMessageCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<ConversationMessageCreateOneResponseDTO | any> {
    const result = await this.userService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new ConversationMessageCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: ConversationMessageReadManyQueryDTO })
  @ApiOkResponse({ type: ConversationMessageReadManyResponseDTO })
  async readMany(
    @Query() query: ConversationMessageReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<ConversationMessageReadManyResponseDTO | any> {
    const { current, total, items, results } = await this.userService.readMany({
      user: req.user,
      dto: query,
    });

    return new ConversationMessageReadManyResponseDTO({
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
  @ApiOkResponse({ type: ConversationMessageReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<ConversationMessageReadOneResponseDTO | any> {
    const result = await this.userService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new ConversationMessageReadOneResponseDTO({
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
