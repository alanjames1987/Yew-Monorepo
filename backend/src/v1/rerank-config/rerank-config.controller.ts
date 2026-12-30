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
  UnprocessableEntityException,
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

import { RerankConfigService } from './rerank-config.service';

import {
  RerankConfigNotFoundError,
  RerankConfigValidationFailedError,
} from './rerank-config.error';

import {
  RerankConfigCreateOneBodyDTO,
  RerankConfigReadManyQueryDTO,
  RerankConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  RerankConfigCreateOneResponseDTO,
  RerankConfigReadManyResponseDTO,
  RerankConfigReadOneResponseDTO,
  RerankConfigUpdateOneResponseDTO,
} from './dto/response.dto';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';
import { OrganizationNotFoundError } from '../organization/organization.error';

@ApiTags('Rerank Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('rerankConfig')
@Controller({
  version: '1',
  path: 'rerank-config',
})
export class RerankConfigController {
  constructor(private readonly rerankConfigService: RerankConfigService) {}

  @Post()
  @ApiBody({ type: RerankConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: RerankConfigCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: RerankConfigCreateOneBodyDTO,
  ): Promise<RerankConfigCreateOneResponseDTO> {
    try {
      const result = await this.rerankConfigService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        topN: body.topN,
        candidateLimit: body.candidateLimit,
      });

      return new RerankConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof RerankConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: RerankConfigReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: RerankConfigReadManyQueryDTO,
  ): Promise<RerankConfigReadManyResponseDTO> {
    const { total, results } = await this.rerankConfigService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new RerankConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: RerankConfigReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<RerankConfigReadOneResponseDTO> {
    try {
      const result = await this.rerankConfigService.readOne(callerOf(req), id);
      return new RerankConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof RerankConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: RerankConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: RerankConfigUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: RerankConfigUpdateOneBodyDTO,
  ): Promise<RerankConfigUpdateOneResponseDTO> {
    try {
      const result = await this.rerankConfigService.updateOne({
        caller: callerOf(req),
        id,
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        topN: body.topN,
        candidateLimit: body.candidateLimit,
      });

      return new RerankConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof RerankConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof RerankConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.rerankConfigService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof RerankConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
