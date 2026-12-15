import {
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';
import { callerOf } from '../../common/permission/caller';

import {
  OrganizationGrants,
  OrganizationGrantService,
} from './organization-grant.service';
import {
  OrganizationGrantNotFoundError,
  OrganizationGrantOwnerError,
} from './organization-grant.error';

import {
  OrganizationGrantReadManyQueryDTO,
  OrganizationGrantUpdateManyBodyDTO,
} from './dto/request.dto';
import { OrganizationGrantReadManyResponseDTO } from './dto/response.dto';

// What someone can do in an organization (Trello pdbQfza6)
@ApiTags('Organization Grant')
@UseGuards(AuthorizationGuard)
@HasGrantResource('organizationGrant')
@Controller({
  version: '1',
  path: 'organization-grant',
})
export class OrganizationGrantController {
  constructor(
    private readonly organizationGrantService: OrganizationGrantService,
  ) {}

  private toResponse(
    grants: OrganizationGrants,
  ): OrganizationGrantReadManyResponseDTO {
    return new OrganizationGrantReadManyResponseDTO({
      ...grants,
      baseline: this.organizationGrantService.baseline(),
      available: this.organizationGrantService.available(),
    });
  }

  private mapError(error: unknown): never {
    if (error instanceof OrganizationGrantNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof OrganizationGrantOwnerError) {
      throw new ConflictException({
        message: error.message,
        code: 'ORGANIZATION_OWNER',
      });
    }
    throw error;
  }

  @Get()
  @ApiOkResponse({ type: OrganizationGrantReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OrganizationGrantReadManyQueryDTO,
  ): Promise<OrganizationGrantReadManyResponseDTO> {
    try {
      return this.toResponse(
        await this.organizationGrantService.readMany(
          callerOf(req),
          query.organizationId,
          query.userId,
        ),
      );
    } catch (error) {
      this.mapError(error);
    }
  }

  @Put()
  @ApiBody({ type: OrganizationGrantUpdateManyBodyDTO })
  @ApiOkResponse({ type: OrganizationGrantReadManyResponseDTO })
  @HasGrantAction('updateMany')
  async updateMany(
    @Req() req: BaseRequest,
    @Body() body: OrganizationGrantUpdateManyBodyDTO,
  ): Promise<OrganizationGrantReadManyResponseDTO> {
    try {
      return this.toResponse(
        await this.organizationGrantService.updateMany({
          caller: callerOf(req),
          organizationId: body.organizationId,
          userId: body.userId,
          permissions: body.permissions,
        }),
      );
    } catch (error) {
      this.mapError(error);
    }
  }
}
