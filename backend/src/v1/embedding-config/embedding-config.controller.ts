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

import { EmbeddingConfigService } from './embedding-config.service';

import {
  EmbeddingConfigNotFoundError,
  EmbeddingConfigValidationFailedError,
} from './embedding-config.error';

import {
  EmbeddingConfigCreateOneBodyDTO,
  EmbeddingConfigReadManyQueryDTO,
  EmbeddingConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  EmbeddingConfigCreateOneResponseDTO,
  EmbeddingConfigReadManyResponseDTO,
  EmbeddingConfigReadOneResponseDTO,
  EmbeddingConfigUpdateOneResponseDTO,
} from './dto/response.dto';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';
import { OrganizationNotFoundError } from '../organization/organization.error';

// Scoped to embedding_config itself - create/validate/provision, list,
// get, rename, delete. Attaching a config to an integration is a separate resource, see
// UserIntegrationEmbeddingConfigController
// (/v1/user-integration-embedding-config).
@ApiTags('Embedding Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('embeddingConfig')
@Controller({
  version: '1',
  path: 'embedding-config',
})
export class EmbeddingConfigController {
  constructor(
    private readonly embeddingConfigService: EmbeddingConfigService,
  ) {}

  @Post()
  @ApiBody({ type: EmbeddingConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: EmbeddingConfigCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: EmbeddingConfigCreateOneBodyDTO,
  ): Promise<EmbeddingConfigCreateOneResponseDTO> {
    try {
      const result = await this.embeddingConfigService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        provider: body.provider,
        model: body.model,
        baseUrl: body.baseUrl,
        chunkSize: body.chunkSize,
        chunkOverlap: body.chunkOverlap,
        apiKey: body.apiKey,
        name: body.name,
        alwaysApply: body.alwaysApply,
      });

      return new EmbeddingConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof EmbeddingConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: EmbeddingConfigReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: EmbeddingConfigReadManyQueryDTO,
  ): Promise<EmbeddingConfigReadManyResponseDTO> {
    const { total, results } = await this.embeddingConfigService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new EmbeddingConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: EmbeddingConfigReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<EmbeddingConfigReadOneResponseDTO> {
    try {
      const result = await this.embeddingConfigService.readOne(
        callerOf(req),
        id,
      );
      return new EmbeddingConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof EmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: EmbeddingConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: EmbeddingConfigUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: EmbeddingConfigUpdateOneBodyDTO,
  ): Promise<EmbeddingConfigUpdateOneResponseDTO> {
    try {
      const result = await this.embeddingConfigService.updateOne({
        caller: callerOf(req),
        id,
        name: body.name,
        alwaysApply: body.alwaysApply,
      });

      return new EmbeddingConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof EmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // Also removes the config's integration attachments and OpenSearch
  // index - see EmbeddingConfigService.deleteOne.
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.embeddingConfigService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof EmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
