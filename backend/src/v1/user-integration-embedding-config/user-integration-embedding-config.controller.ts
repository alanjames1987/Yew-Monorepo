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
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';
import { CustomLoggerService } from '../../common/logger/logger.service';

import { UserIntegrationEmbeddingConfigService } from './user-integration-embedding-config.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';

import {
  UserIntegrationEmbeddingConfigNotFoundError,
  UserIntegrationEmbeddingConfigAlreadyExistsError,
} from './user-integration-embedding-config.error';
import { userIntegrationEmbeddingConfigLogs } from './user-integration-embedding-config.log';
import { UserIntegrationService } from '../user-integration/user-integration.service';
import { UserIntegrationNotFoundError } from '../user-integration/user-integration.error';
import { EmbeddingConfigNotFoundError } from '../embedding-config/embedding-config.error';

import {
  UserIntegrationEmbeddingConfigCreateOneBodyDTO,
  UserIntegrationEmbeddingConfigReadManyQueryDTO,
  UserIntegrationEmbeddingConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  UserIntegrationEmbeddingConfigCreateOneResponseDTO,
  UserIntegrationEmbeddingConfigReadManyResponseDTO,
  UserIntegrationEmbeddingConfigReadOneResponseDTO,
  UserIntegrationEmbeddingConfigUpdateOneResponseDTO,
} from './dto/response.dto';

// Full first-class resource, same shape as every other resource in this
// API (createOne/readMany/readOne/updateOne/deleteOne) - deliberately not
// a nested "attach/detach" action under /v1/embedding-config, since a
// user_integration_embedding_config row is a real record (id, timestamps,
// its own chunk overrides), not just a boolean flag on some other
// resource. See plans/advanced-search-vector-embeddings.md.
@ApiTags('User Integration Embedding Config')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'user-integration-embedding-config',
})
export class UserIntegrationEmbeddingConfigController {
  constructor(
    private readonly service: UserIntegrationEmbeddingConfigService,
    private readonly embeddingReindexProducer: EmbeddingReindexProducer,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly logger: CustomLoggerService,
  ) {}

  @Post()
  @ApiBody({ type: UserIntegrationEmbeddingConfigCreateOneBodyDTO })
  @ApiCreatedResponse({
    type: UserIntegrationEmbeddingConfigCreateOneResponseDTO,
  })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserIntegrationEmbeddingConfigCreateOneBodyDTO,
  ): Promise<UserIntegrationEmbeddingConfigCreateOneResponseDTO> {
    try {
      const result = await this.service.createOne({
        userId: req.user.id,
        userIntegrationId: body.userIntegrationId,
        embeddingConfigId: body.embeddingConfigId,
        chunkSize: body.chunkSize,
        chunkOverlap: body.chunkOverlap,
      });

      // Attaching a config is the moment the user actually wants search
      // to work for this integration - backfill existing content against
      // it immediately rather than only embedding content from here on.
      // Composed here, not inside UserIntegrationEmbeddingConfigService
      // itself, because EmbeddingIndexerService (which the queue's
      // processor calls) already depends on that service (for reading
      // attached configs) - adding the reverse dependency there would be
      // circular. This only enqueues page 0 and returns - see
      // EmbeddingReindexProducer/EmbeddingReindexProcessor for why that's
      // enough to process the whole integration, not just one page. An
      // enqueue failure doesn't fail the attach - the row is still
      // valid/useful on its own, and the reindex/:userIntegrationId route
      // below is the recovery path.
      try {
        await this.embeddingReindexProducer.enqueueReindex(
          result.userIntegrationId,
        );
      } catch (reindexError) {
        this.logger.errorWithContext(
          userIntegrationEmbeddingConfigLogs.createOneAutoReindexFailed.replace(
            {
              userIntegrationId: result.userIntegrationId,
              embeddingConfigId: result.embeddingConfigId,
              error:
                reindexError instanceof Error
                  ? reindexError.message
                  : String(reindexError),
            },
          ),
          reindexError instanceof Error ? reindexError.stack || '' : '',
          {
            module: 'UserIntegrationEmbeddingConfigController',
            method: 'createOne',
            userIntegrationId: result.userIntegrationId,
            embeddingConfigId: result.embeddingConfigId,
          },
        );
      }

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
  async reindex(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<{ queued: boolean }> {
    try {
      // Ownership check - throws UserIntegrationNotFoundError if this
      // integration isn't the caller's.
      await this.userIntegrationService.readOne({
        user: { id: req.user.id },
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
  @ApiQuery({ type: UserIntegrationEmbeddingConfigReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationEmbeddingConfigReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationEmbeddingConfigReadManyQueryDTO,
  ): Promise<UserIntegrationEmbeddingConfigReadManyResponseDTO> {
    const { total, results } = await this.service.readMany({
      userId: req.user.id,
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
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationEmbeddingConfigReadOneResponseDTO> {
    try {
      const result = await this.service.readOne(req.user.id, id);
      return new UserIntegrationEmbeddingConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserIntegrationEmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: UserIntegrationEmbeddingConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserIntegrationEmbeddingConfigUpdateOneResponseDTO })
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: UserIntegrationEmbeddingConfigUpdateOneBodyDTO,
  ): Promise<UserIntegrationEmbeddingConfigUpdateOneResponseDTO> {
    try {
      const result = await this.service.updateOne({
        userId: req.user.id,
        id,
        chunkSize: body.chunkSize,
        chunkOverlap: body.chunkOverlap,
      });

      return new UserIntegrationEmbeddingConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserIntegrationEmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.service.deleteOne({ userId: req.user.id, id });
    } catch (error) {
      if (error instanceof UserIntegrationEmbeddingConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
