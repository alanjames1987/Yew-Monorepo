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

import { WorkspaceService } from './workspace.service';

// DTOs

import {
  WorkspaceCreateOneBodyDTO,
  WorkspaceCreateOneResponseDTO,
} from './dto/create-one.dto';

import {
  WorkspaceUpdateOneBodyDTO,
  WorkspaceUpdateOneResponseDTO,
} from './dto/update-one.dto';

import { WorkspaceReadOneResponseDTO } from './dto/read-one.dto';

import {
  WorkspaceReadManyQueryDTO,
  WorkspaceReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('Workspace')
@Controller({
  version: '1',
  path: 'workspace',
})
export class WorkspaceController {
  constructor(private readonly workspaceService: WorkspaceService) {}

  @Post()
  @ApiBody({ type: WorkspaceCreateOneBodyDTO })
  @ApiCreatedResponse({ type: WorkspaceCreateOneResponseDTO })
  async createOne(
    @Body() body: WorkspaceCreateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<WorkspaceCreateOneResponseDTO | any> {
    const result = await this.workspaceService.createOne({
      user: req.user,
      dto: body,
    });

    if (!result) {
      // TODO: throw error
    }

    return new WorkspaceCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @ApiQuery({ type: WorkspaceReadManyQueryDTO })
  @ApiOkResponse({ type: WorkspaceReadManyResponseDTO })
  async readMany(
    @Query() query: WorkspaceReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<WorkspaceReadManyResponseDTO | any> {
    const { current, total, items, results } =
      await this.workspaceService.readMany({
        user: req.user,
        dto: query,
      });

    return new WorkspaceReadManyResponseDTO({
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
  @ApiOkResponse({ type: WorkspaceReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<WorkspaceReadOneResponseDTO | any> {
    const result = await this.workspaceService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new WorkspaceReadOneResponseDTO({
      result: result,
    });
  }

  @Patch(':id')
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: WorkspaceUpdateOneBodyDTO })
  @ApiOkResponse({ type: WorkspaceUpdateOneResponseDTO })
  async updateOne(
    @Param('id') _id: string,
    @Body() body: WorkspaceUpdateOneBodyDTO,
    @Req() req: BaseRequest,
  ): Promise<WorkspaceUpdateOneResponseDTO | any> {
    const result = await this.workspaceService.updateOne({
      user: req.user,
      _id: _id,
      dto: body,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new WorkspaceUpdateOneResponseDTO({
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
