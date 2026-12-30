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

import { AgentConfigService } from './agent-config.service';
import { readAgentServiceStatus } from './agent-service-status';

import {
  AgentConfigNotFoundError,
  AgentConfigValidationFailedError,
} from './agent-config.error';

import {
  AgentConfigCreateOneBodyDTO,
  AgentConfigReadManyQueryDTO,
  AgentConfigUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  AgentConfigCreateOneResponseDTO,
  AgentConfigReadManyResponseDTO,
  AgentConfigReadOneResponseDTO,
  AgentConfigServiceStatusResponseDTO,
  AgentConfigUpdateOneResponseDTO,
} from './dto/response.dto';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';
import { OrganizationNotFoundError } from '../organization/organization.error';

@ApiTags('Agent Config')
@UseGuards(AuthorizationGuard)
@HasGrantResource('agentConfig')
@Controller({
  version: '1',
  path: 'agent-config',
})
export class AgentConfigController {
  constructor(private readonly agentConfigService: AgentConfigService) {}

  @Post()
  @ApiBody({ type: AgentConfigCreateOneBodyDTO })
  @ApiCreatedResponse({ type: AgentConfigCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: AgentConfigCreateOneBodyDTO,
  ): Promise<AgentConfigCreateOneResponseDTO> {
    try {
      const result = await this.agentConfigService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        prompt: body.prompt,
        maxSteps: body.maxSteps,
      });

      return new AgentConfigCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof AgentConfigValidationFailedError) {
        throw new UnprocessableEntityException(error.message);
      }
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: AgentConfigReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: AgentConfigReadManyQueryDTO,
  ): Promise<AgentConfigReadManyResponseDTO> {
    const { total, results } = await this.agentConfigService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new AgentConfigReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  // Declared before GET :id so "service-status" isn't read as an id.
  @Get('service-status')
  @ApiOkResponse({ type: AgentConfigServiceStatusResponseDTO })
  @HasGrantAction('read')
  async readServiceStatus(): Promise<AgentConfigServiceStatusResponseDTO> {
    const result = await readAgentServiceStatus();
    return new AgentConfigServiceStatusResponseDTO({ result });
  }

  @Get(':id')
  @ApiOkResponse({ type: AgentConfigReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<AgentConfigReadOneResponseDTO> {
    try {
      const result = await this.agentConfigService.readOne(callerOf(req), id);
      return new AgentConfigReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof AgentConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiBody({ type: AgentConfigUpdateOneBodyDTO })
  @ApiOkResponse({ type: AgentConfigUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: AgentConfigUpdateOneBodyDTO,
  ): Promise<AgentConfigUpdateOneResponseDTO> {
    try {
      const result = await this.agentConfigService.updateOne({
        caller: callerOf(req),
        id,
        provider: body.provider,
        apiKey: body.apiKey,
        model: body.model,
        baseUrl: body.baseUrl,
        name: body.name,
        prompt: body.prompt,
        maxSteps: body.maxSteps,
      });

      return new AgentConfigUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof AgentConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof AgentConfigValidationFailedError) {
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
      await this.agentConfigService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof AgentConfigNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
