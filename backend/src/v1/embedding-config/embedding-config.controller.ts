import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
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
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { EmbeddingConfigService } from './embedding-config.service';
import { EmbeddingIndexerService } from './embedding-indexer.service';

import {
  EmbeddingConfigNotFoundError,
  EmbeddingConfigValidationFailedError,
  UserIntegrationEmbeddingConfigAlreadyAttachedError,
  UserIntegrationEmbeddingConfigNotFoundError,
} from './embedding-config.error';
import { UserIntegrationNotFoundError } from '../user-integration/user-integration.error';

import {
  EmbeddingConfigCreateOneBodyDTO,
  EmbeddingConfigReadManyQueryDTO,
  UserIntegrationEmbeddingConfigAttachBodyDTO,
} from './dto/request.dto';

import {
  EmbeddingConfigCreateOneResponseDTO,
  EmbeddingConfigReadManyResponseDTO,
  EmbeddingConfigReadOneResponseDTO,
  UserIntegrationEmbeddingConfigCreateOneResponseDTO,
  UserIntegrationEmbeddingConfigReadManyResponseDTO,
} from './dto/response.dto';

@ApiTags('Embedding Config')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'embedding-config',
})
export class EmbeddingConfigController {
  constructor(
    private readonly embeddingConfigService: EmbeddingConfigService,
    private readonly embeddingIndexerService: EmbeddingIndexerService,
  ) {}

  @Post()
  @ApiBody({ type: EmbeddingConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: EmbeddingConfigCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: EmbeddingConfigCreateOneBodyDTO,
  ): Promise<EmbeddingConfigCreateOneResponseDTO> {
    try {
      const result = await this.embeddingConfigService.createOne({
        userId: req.user.id,
        provider: body.provider,
        credentials: body.credentials,
        config: body.config,
      });

      return new EmbeddingConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof EmbeddingConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: EmbeddingConfigReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: EmbeddingConfigReadManyQueryDTO,
  ): Promise<EmbeddingConfigReadManyResponseDTO> {
    const { total, results } = await this.embeddingConfigService.readMany({
      userId: req.user.id,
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
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<EmbeddingConfigReadOneResponseDTO> {
    try {
      const result = await this.embeddingConfigService.readOne(req.user.id, id);
      return new EmbeddingConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof EmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Post(':userIntegrationId/attachments')
  @ApiBody({ type: UserIntegrationEmbeddingConfigAttachBodyDTO })
  @ApiCreatedResponse({
    type: UserIntegrationEmbeddingConfigCreateOneResponseDTO,
  })
  async attach(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
    @Body() body: UserIntegrationEmbeddingConfigAttachBodyDTO,
  ): Promise<UserIntegrationEmbeddingConfigCreateOneResponseDTO> {
    try {
      const result = await this.embeddingConfigService.attach({
        userId: req.user.id,
        userIntegrationId,
        embeddingConfigId: body.embeddingConfigId,
      });

      return new UserIntegrationEmbeddingConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (
        error instanceof UserIntegrationNotFoundError ||
        error instanceof EmbeddingConfigNotFoundError
      ) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof UserIntegrationEmbeddingConfigAlreadyAttachedError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get(':userIntegrationId/attachments')
  @ApiOkResponse({ type: UserIntegrationEmbeddingConfigReadManyResponseDTO })
  async readManyAttached(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<EmbeddingConfigReadManyResponseDTO> {
    try {
      const results = await this.embeddingConfigService.readManyAttachedForUser(
        req.user.id,
        userIntegrationId,
      );

      return new EmbeddingConfigReadManyResponseDTO({
        query: { userIntegrationId },
        pagination: { total: results.length },
        results,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // Synchronous for V1, matching the "fewest steps to prove the pipeline"
  // scope - a large integration's full content re-embedding will block
  // this request for its whole duration. Moving this onto the existing
  // task-runner queue is a reasonable follow-up, not required to prove
  // the pipeline works (see plans/advanced-search-vector-embeddings.md
  // "Suggested build order").
  @Post(':userIntegrationId/reindex')
  @HttpCode(HttpStatus.OK)
  async reindex(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<{ contentCount: number }> {
    try {
      // Ownership check - throws UserIntegrationNotFoundError if this
      // integration isn't the caller's.
      await this.embeddingConfigService.readManyAttachedForUser(
        req.user.id,
        userIntegrationId,
      );

      return await this.embeddingIndexerService.reindexIntegration(
        userIntegrationId,
      );
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':userIntegrationId/attachments/:embeddingConfigId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async detach(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
    @Param('embeddingConfigId') embeddingConfigId: string,
  ): Promise<void> {
    try {
      await this.embeddingConfigService.detach({
        userId: req.user.id,
        userIntegrationId,
        embeddingConfigId,
      });
    } catch (error) {
      if (
        error instanceof UserIntegrationNotFoundError ||
        error instanceof UserIntegrationEmbeddingConfigNotFoundError
      ) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
