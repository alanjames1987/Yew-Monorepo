import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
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
import { activeOrganizationId, callerOf } from '../../common/permission/caller';

import {
  OrganizationGrants,
  OrganizationGrantService,
} from './organization-grant.service';
import {
  OrganizationGrantAdminError,
  OrganizationGrantNotFoundError,
  OrganizationGrantNotHeldError,
  OrganizationGrantOwnerError,
  OrganizationGrantSelfError,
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
    if (error instanceof OrganizationGrantSelfError) {
      throw new ForbiddenException({
        message: error.message,
        code: 'GRANT_SELF',
      });
    }
    if (error instanceof OrganizationGrantNotHeldError) {
      throw new ForbiddenException({
        message: error.message,
        code: 'GRANT_NOT_HELD',
        permissions: error.permissions,
      });
    }
    if (error instanceof OrganizationGrantAdminError) {
      throw new ForbiddenException({
        message: error.message,
        code: 'GRANT_ADMIN',
      });
    }
    throw error;
  }

  @Get()
  @ApiOkResponse({ type: OrganizationGrantReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OrganizationGrantReadManyQueryDTO,
  ): Promise<OrganizationGrantReadManyResponseDTO> {
    try {
      return this.toResponse(
        await this.organizationGrantService.readMany(
          callerOf(req),
          activeOrganizationId(callerOf(req)),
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
  @HasGrantAction('update')
  async updateMany(
    @Req() req: BaseRequest,
    @Body() body: OrganizationGrantUpdateManyBodyDTO,
  ): Promise<OrganizationGrantReadManyResponseDTO> {
    try {
      return this.toResponse(
        await this.organizationGrantService.updateMany({
          caller: callerOf(req),
          organizationId: activeOrganizationId(callerOf(req)),
          userId: body.userId,
          permissions: body.permissions,
        }),
      );
    } catch (error) {
      this.mapError(error);
    }
  }
}
