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
  HttpStatus,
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

// system libs

import { AuthorizationGuard } from '../../auth/authorization.guard';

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

import { UserReadOneMeResponseDTO } from './dto/read-one-me.dto';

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
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: UserReadManyQueryDTO })
  @ApiOkResponse({ type: UserReadManyResponseDTO })
  async readMany(
    @Query() query: UserReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<UserReadManyResponseDTO | any> {
    const { total, results } = await this.userService.readMany({
      user: req.user,
      dto: query,
    });

    return new UserReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get('me')
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: UserReadOneMeResponseDTO })
  async readOneMe(
    @Req() req: BaseRequest,
  ): Promise<UserReadOneMeResponseDTO | any> {
    console.log(req.user);

    const result = await this.userService.readOneMe({
      user: req.user,
    });

    if (!result) {
      throw new NotFoundException(`record not found`);
    }

    return new UserReadOneMeResponseDTO({
      result: result,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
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
  @UseGuards(AuthorizationGuard)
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
  @UseGuards(AuthorizationGuard)
  @ApiParam({ name: 'id', type: String })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<void | any> {
    await this.userService.deleteOne({
      user: req.user,
      _id: _id,
    });
  }
}
