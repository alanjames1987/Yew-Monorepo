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

import { CitationConfigService } from './citation-config.service';

import {
  CitationConfigNotFoundError,
  CitationConfigValidationFailedError,
} from './citation-config.error';

import {
  CitationConfigCreateOneBodyDTO,
  CitationConfigReadManyQueryDTO,
  CitationConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  CitationConfigCreateOneResponseDTO,
  CitationConfigReadManyResponseDTO,
  CitationConfigReadOneResponseDTO,
  CitationConfigUpdateOneResponseDTO,
} from './dto/response.dto';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';
import { OrganizationNotFoundError } from '../organization/organization.error';

@ApiTags('Citation Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('citationConfig')
@Controller({
  version: '1',
  path: 'citation-config',
})
export class CitationConfigController {
  constructor(private readonly citationConfigService: CitationConfigService) {}

  @Post()
  @ApiBody({ type: CitationConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: CitationConfigCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: CitationConfigCreateOneBodyDTO,
  ): Promise<CitationConfigCreateOneResponseDTO> {
    try {
      const result = await this.citationConfigService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        minConfidence: body.minConfidence,
      });

      return new CitationConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof CitationConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: CitationConfigReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: CitationConfigReadManyQueryDTO,
  ): Promise<CitationConfigReadManyResponseDTO> {
    const { total, results } = await this.citationConfigService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new CitationConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: CitationConfigReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<CitationConfigReadOneResponseDTO> {
    try {
      const result = await this.citationConfigService.readOne(
        callerOf(req),
        id,
      );
      return new CitationConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof CitationConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: CitationConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: CitationConfigUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: CitationConfigUpdateOneBodyDTO,
  ): Promise<CitationConfigUpdateOneResponseDTO> {
    try {
      const result = await this.citationConfigService.updateOne({
        caller: callerOf(req),
        id,
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        minConfidence: body.minConfidence,
      });

      return new CitationConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof CitationConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof CitationConfigValidationFailedError) {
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
      await this.citationConfigService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof CitationConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
