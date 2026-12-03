import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import {
  OrganizationFirstOrganizationAlreadyCreatedError,
  OrganizationNotFoundError,
} from './organization.error';

import { OrganizationService } from './organization.service';

import {
  OrganizationCreateOneBodyDTO,
  OrganizationReadManyQueryDTO,
  OrganizationUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  OrganizationCreateBootstrapResponseDTO,
  OrganizationCreateOneResponseDTO,
  OrganizationReadManyResponseDTO,
  OrganizationReadBootstrapStatusResponseDTO,
  OrganizationReadOneResponseDTO,
  OrganizationUpdateOneResponseDTO,
} from './dto/response.dto';

// Deliberately no permission checks yet: any logged-in user can manage any
// row here. Membership grants nothing until permissions exist, and this has
// to be locked down before it does (Trello j6DdErcE).
@ApiTags('Organization')
@Controller({
  version: '1',
  path: 'organization',
})
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  // First run only, before anyone can log in: refused once any organization
  // exists. The first account is created after it (POST /v1/user/bootstrap).
  @Get('bootstrap-status')
  @ApiOkResponse({ type: OrganizationReadBootstrapStatusResponseDTO })
  async readBootstrapStatus(): Promise<OrganizationReadBootstrapStatusResponseDTO> {
    const result = await this.organizationService.readBootstrapStatus();

    return new OrganizationReadBootstrapStatusResponseDTO({ result });
  }

  @Post('bootstrap')
  @ApiBody({ type: OrganizationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: OrganizationCreateBootstrapResponseDTO })
  async createBootstrap(
    @Body() body: OrganizationCreateOneBodyDTO,
  ): Promise<OrganizationCreateBootstrapResponseDTO> {
    try {
      const result = await this.organizationService.createBootstrap({
        name: body.name,
      });

      return new OrganizationCreateBootstrapResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationFirstOrganizationAlreadyCreatedError) {
        throw new ConflictException({
          message: error.message,
          code: 'FIRST_ORGANIZATION_ALREADY_CREATED',
        });
      }
      throw error;
    }
  }

  @Post()
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: OrganizationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: OrganizationCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: OrganizationCreateOneBodyDTO,
  ): Promise<OrganizationCreateOneResponseDTO> {
    const result = await this.organizationService.createOne({
      userId: req.user.id,
      name: body.name,
    });

    return new OrganizationCreateOneResponseDTO({ result });
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: OrganizationReadManyResponseDTO })
  async readMany(
    @Query() query: OrganizationReadManyQueryDTO,
  ): Promise<OrganizationReadManyResponseDTO> {
    const { total, results } = await this.organizationService.readMany(query);

    return new OrganizationReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: OrganizationReadOneResponseDTO })
  async readOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationReadOneResponseDTO> {
    try {
      const result = await this.organizationService.readOne(id);

      return new OrganizationReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: OrganizationUpdateOneBodyDTO })
  @ApiOkResponse({ type: OrganizationUpdateOneResponseDTO })
  async updateOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OrganizationUpdateOneBodyDTO,
  ): Promise<OrganizationUpdateOneResponseDTO> {
    try {
      const result = await this.organizationService.updateOne({
        id,
        name: body.name,
      });

      return new OrganizationUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // No delete for now (Trello yZHpHevi): an organization owns configs, and
  // deleting one must clean them up first. Moving configs out comes first
  // (Trello pzE3AUCm).
}
