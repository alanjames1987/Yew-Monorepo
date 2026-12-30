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

import { RagConfigService } from './rag-config.service';

import {
  RagConfigNotFoundError,
  RagConfigValidationFailedError,
} from './rag-config.error';

import {
  RagConfigCreateOneBodyDTO,
  RagConfigReadManyQueryDTO,
  RagConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  RagConfigCreateOneResponseDTO,
  RagConfigReadManyResponseDTO,
  RagConfigReadOneResponseDTO,
  RagConfigUpdateOneResponseDTO,
} from './dto/response.dto';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';
import { OrganizationNotFoundError } from '../organization/organization.error';

@ApiTags('RAG Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('ragConfig')
@Controller({
  version: '1',
  path: 'rag-config',
})
export class RagConfigController {
  constructor(private readonly ragConfigService: RagConfigService) {}

  @Post()
  @ApiBody({ type: RagConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: RagConfigCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: RagConfigCreateOneBodyDTO,
  ): Promise<RagConfigCreateOneResponseDTO> {
    try {
      const result = await this.ragConfigService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        prompt: body.prompt,
      });

      return new RagConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof RagConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: RagConfigReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: RagConfigReadManyQueryDTO,
  ): Promise<RagConfigReadManyResponseDTO> {
    const { total, results } = await this.ragConfigService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new RagConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: RagConfigReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<RagConfigReadOneResponseDTO> {
    try {
      const result = await this.ragConfigService.readOne(callerOf(req), id);
      return new RagConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof RagConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: RagConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: RagConfigUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: RagConfigUpdateOneBodyDTO,
  ): Promise<RagConfigUpdateOneResponseDTO> {
    try {
      const result = await this.ragConfigService.updateOne({
        caller: callerOf(req),
        id,
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        prompt: body.prompt,
      });

      return new RagConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof RagConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof RagConfigValidationFailedError) {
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
      await this.ragConfigService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof RagConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
