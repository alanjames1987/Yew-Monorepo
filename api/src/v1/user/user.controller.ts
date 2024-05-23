import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  HttpCode,
  NotFoundException,
  HttpStatus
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

import { UserService } from './user.service';

// DTOs

import {
  UserCreateOneBodyDTO,
  UserCreateOneResponseDTO,
} from './dto/create-one.dto';

import {
  UserUpdateOneBodyDTO,
  UserUpdateOneResponseDTO,
} from './dto/update-one.dto';

import { UserReadOneResponseDTO } from './dto/read-one.dto';

import {
  UserReadManyQueryDTO,
  UserReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('User')
@Controller({
  version: '1',
  path: 'user',
})
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  @ApiBody({ type: UserCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserCreateOneResponseDTO })
  async createOne(
    @Body() body: UserCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<UserCreateOneResponseDTO | any> {
    const result = await this.userService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new UserCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: UserReadManyQueryDTO })
  @ApiOkResponse({ type: UserReadManyResponseDTO })
  async readMany(
    @Query() query: UserReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<UserReadManyResponseDTO | any> {
    const { current, total, items, results } = await this.userService.readMany({
      user: req.user,
      dto: query,
    });

    return new UserReadManyResponseDTO({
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
  @ApiOkResponse({ type: UserReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<UserReadOneResponseDTO | any> {
    const result = await this.userService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserReadOneResponseDTO({
      result: result,
    });
  }

  @Patch(':id')
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: UserUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserUpdateOneResponseDTO })
  async updateOne(
    @Param('id') _id: string,
    @Body() body: UserUpdateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<UserUpdateOneResponseDTO | any> {
    const result = await this.userService.updateOne({
      user: req.user,
      _id: _id,
      dto: body,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserUpdateOneResponseDTO({
      result: result,
    });
  }

  @Delete(':id')
  @ApiParam({ name: 'id', type: String })
  @HttpCode(HttpStatus.NO_CONTENT)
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
  
    return '';
  }
}
