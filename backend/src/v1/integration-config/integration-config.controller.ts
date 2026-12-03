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

import { IntegrationConfigService } from './integration-config.service';

import {
  IntegrationConfigAlreadyExistsError,
  IntegrationConfigNotFoundError,
} from './integration-config.error';

import {
  IntegrationConfigCreateOneBodyDTO,
  IntegrationConfigReadManyQueryDTO,
  IntegrationConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  IntegrationConfigCreateOneResponseDTO,
  IntegrationConfigReadManyResponseDTO,
  IntegrationConfigReadOneResponseDTO,
  IntegrationConfigUpdateOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

@ApiTags('Integration Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('integrationConfig')
@Controller({
  version: '1',
  path: 'integration-config',
})
export class IntegrationConfigController {
  constructor(
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  @Post()
  @ApiBody({ type: IntegrationConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: IntegrationConfigCreateOneResponseDTO })
  @HasGrantAction('createOne')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: IntegrationConfigCreateOneBodyDTO,
  ): Promise<IntegrationConfigCreateOneResponseDTO> {
    try {
      const result = await this.integrationConfigService.createOne({
        caller: callerOf(req),
        integrationDomain: body.integrationDomain,
        credentials: body.credentials,
      });

      return new IntegrationConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof IntegrationConfigAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: IntegrationConfigReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: IntegrationConfigReadManyQueryDTO,
  ): Promise<IntegrationConfigReadManyResponseDTO> {
    const { total, results } = await this.integrationConfigService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new IntegrationConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: IntegrationConfigReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<IntegrationConfigReadOneResponseDTO> {
    try {
      const result = await this.integrationConfigService.readOne(
        callerOf(req),
        id,
      );
      return new IntegrationConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof IntegrationConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: IntegrationConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: IntegrationConfigUpdateOneResponseDTO })
  @HasGrantAction('updateOne')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: IntegrationConfigUpdateOneBodyDTO,
  ): Promise<IntegrationConfigUpdateOneResponseDTO> {
    try {
      const result = await this.integrationConfigService.updateOne({
        caller: callerOf(req),
        id,
        credentials: body.credentials,
      });

      return new IntegrationConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof IntegrationConfigNotFoundError) {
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
      await this.integrationConfigService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof IntegrationConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
