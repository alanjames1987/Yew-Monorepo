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

import { UserWorkspaceService } from './user-workspace.service';

// DTOs

import {
  UserWorkspaceCreateOneBodyDTO,
  UserWorkspaceCreateOneResponseDTO,
} from './dto/create-one.dto';

import {
  UserWorkspaceUpdateOneBodyDTO,
  UserWorkspaceUpdateOneResponseDTO,
} from './dto/update-one.dto';

import { UserWorkspaceReadOneResponseDTO } from './dto/read-one.dto';

import {
  UserWorkspaceReadManyQueryDTO,
  UserWorkspaceReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('UserWorkspace')
@Controller({
  version: '1',
  path: 'workspace',
})
export class UserWorkspaceController {
  constructor(private readonly workspaceService: UserWorkspaceService) {}

  @Post()
  @ApiBody({ type: UserWorkspaceCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserWorkspaceCreateOneResponseDTO })
  async createOne(
    @Body() body: UserWorkspaceCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<UserWorkspaceCreateOneResponseDTO | any> {
    const result = await this.workspaceService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new UserWorkspaceCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: UserWorkspaceReadManyQueryDTO })
  @ApiOkResponse({ type: UserWorkspaceReadManyResponseDTO })
  async readMany(
    @Query() query: UserWorkspaceReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<UserWorkspaceReadManyResponseDTO | any> {
    const { current, total, items, results } =
      await this.workspaceService.readMany({
        user: req.user,
        dto: query,
      });

    return new UserWorkspaceReadManyResponseDTO({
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
  @ApiOkResponse({ type: UserWorkspaceReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<UserWorkspaceReadOneResponseDTO | any> {
    const result = await this.workspaceService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserWorkspaceReadOneResponseDTO({
      result: result,
    });
  }

  @Patch(':id')
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: UserWorkspaceUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserWorkspaceUpdateOneResponseDTO })
  async updateOne(
    @Param('id') _id: string,
    @Body() body: UserWorkspaceUpdateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<UserWorkspaceUpdateOneResponseDTO | any> {
    const result = await this.workspaceService.updateOne({
      user: req.user,
      _id: _id,
      dto: body,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserWorkspaceUpdateOneResponseDTO({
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
    const result = await this.workspaceService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return '';
  }
}
