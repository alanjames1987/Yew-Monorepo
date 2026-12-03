import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { ApiKeyService } from './api-key.service';

import { ApiKeyNotFoundError } from './api-key.error';

import {
  ApiKeyCreateOneBodyDTO,
  ApiKeyReadManyQueryDTO,
  ApiKeyUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  ApiKeyCreateOneResponseDTO,
  ApiKeyReadManyResponseDTO,
  ApiKeyReadOneResponseDTO,
  ApiKeyUpdateOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

@ApiTags('API Key')
@UseGuards(AuthorizationGuard)
@HasGrantResource('apiKey')
@Controller({
  version: '1',
  path: 'api-key',
})
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Post()
  @ApiBody({ type: ApiKeyCreateOneBodyDTO })
  @ApiCreatedResponse({ type: ApiKeyCreateOneResponseDTO })
  @HasGrantAction('createOne')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: ApiKeyCreateOneBodyDTO,
  ): Promise<ApiKeyCreateOneResponseDTO> {
    const result = await this.apiKeyService.createOne({
      caller: callerOf(req),
      name: body.name,
    });

    return new ApiKeyCreateOneResponseDTO({ result });
  }

  @Get()
  @ApiOkResponse({ type: ApiKeyReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: ApiKeyReadManyQueryDTO,
  ): Promise<ApiKeyReadManyResponseDTO> {
    const { total, results } = await this.apiKeyService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new ApiKeyReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: ApiKeyReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<ApiKeyReadOneResponseDTO> {
    try {
      const result = await this.apiKeyService.readOne(callerOf(req), id);
      return new ApiKeyReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof ApiKeyNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: ApiKeyUpdateOneBodyDTO })
  @ApiOkResponse({ type: ApiKeyUpdateOneResponseDTO })
  @HasGrantAction('updateOne')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: ApiKeyUpdateOneBodyDTO,
  ): Promise<ApiKeyUpdateOneResponseDTO> {
    try {
      const result = await this.apiKeyService.updateOne({
        caller: callerOf(req),
        id,
        name: body.name,
      });

      return new ApiKeyUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof ApiKeyNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('deleteOne')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.apiKeyService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof ApiKeyNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
