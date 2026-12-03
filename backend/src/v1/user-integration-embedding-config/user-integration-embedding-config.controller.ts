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
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationEmbeddingConfigService } from './user-integration-embedding-config.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';

import {
  UserIntegrationEmbeddingConfigNotFoundError,
  UserIntegrationEmbeddingConfigAlreadyExistsError,
} from './user-integration-embedding-config.error';
import { UserIntegrationService } from '../user-integration/user-integration.service';
import { UserIntegrationNotFoundError } from '../user-integration/user-integration.error';
import { EmbeddingConfigNotFoundError } from '../embedding-config/embedding-config.error';

import {
  UserIntegrationEmbeddingConfigCreateOneBodyDTO,
  UserIntegrationEmbeddingConfigReadManyQueryDTO,
} from './dto/request.dto';

import {
  UserIntegrationEmbeddingConfigCreateOneResponseDTO,
  UserIntegrationEmbeddingConfigReadManyResponseDTO,
  UserIntegrationEmbeddingConfigReadOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

// Full first-class resource (createOne/readMany/readOne/deleteOne) -
// deliberately not a nested "attach/detach" action under
// /v1/embedding-config, since a user_integration_embedding_config row is a
// real record (id, timestamps), not just a boolean flag on some other
// resource. It is immutable once created - to change which config an
// integration uses, detach and attach a new one. See
// plans/advanced-search-vector-embeddings.md.
@ApiTags('User Integration Embedding Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('userIntegrationEmbeddingConfig')
@Controller({
  version: '1',
  path: 'user-integration-embedding-config',
})
export class UserIntegrationEmbeddingConfigController {
  constructor(
    private readonly service: UserIntegrationEmbeddingConfigService,
    private readonly embeddingReindexProducer: EmbeddingReindexProducer,
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Post()
  @ApiBody({ type: UserIntegrationEmbeddingConfigCreateOneBodyDTO })
  @ApiCreatedResponse({
    type: UserIntegrationEmbeddingConfigCreateOneResponseDTO,
  })
  @HasGrantAction('createOne')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserIntegrationEmbeddingConfigCreateOneBodyDTO,
  ): Promise<UserIntegrationEmbeddingConfigCreateOneResponseDTO> {
    try {
      const result = await this.service.createOne({
        caller: callerOf(req),
        userIntegrationId: body.userIntegrationId,
        embeddingConfigId: body.embeddingConfigId,
      });

      // The service queues the backfill reindex itself, so every
      // attachment gets one no matter who creates it.
      return new UserIntegrationEmbeddingConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (
        error instanceof UserIntegrationNotFoundError ||
        error instanceof EmbeddingConfigNotFoundError
      ) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof UserIntegrationEmbeddingConfigAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  // Queues a reindex of every content row for this integration against
  // all of its currently-attached configs - doesn't re-pull from the
  // external source, only reprocesses content already stored locally.
  // Async: this only enqueues page 0 of the job and returns immediately -
  // see EmbeddingReindexProducer/EmbeddingReindexProcessor for how it
  // pages through the rest without blocking this request or holding
  // everything in memory at once. Registered ahead of the readMany/:id
  // routes below so "reindex" as a path segment is never ambiguous with
  // them.
  @Post('reindex/:userIntegrationId')
  @HttpCode(HttpStatus.OK)
  @HasGrantAction('reindex')
  async reindex(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<{ queued: boolean }> {
    try {
      // Ownership check - throws UserIntegrationNotFoundError if this
      // integration isn't the caller's.
      await this.userIntegrationService.readOne({
        caller: callerOf(req),
        id: userIntegrationId,
      });

      await this.embeddingReindexProducer.enqueueReindex(userIntegrationId);

      return { queued: true };
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: UserIntegrationEmbeddingConfigReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationEmbeddingConfigReadManyQueryDTO,
  ): Promise<UserIntegrationEmbeddingConfigReadManyResponseDTO> {
    const { total, results } = await this.service.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new UserIntegrationEmbeddingConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: UserIntegrationEmbeddingConfigReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationEmbeddingConfigReadOneResponseDTO> {
    try {
      const result = await this.service.readOne(callerOf(req), id);
      return new UserIntegrationEmbeddingConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserIntegrationEmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @HasGrantAction('deleteOne')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.service.deleteOne({ caller: callerOf(req), id });
    } catch (error) {
      if (error instanceof UserIntegrationEmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
