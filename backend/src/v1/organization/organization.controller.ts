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
  HttpCode,
  HttpStatus,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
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

import {
  OrganizationFirstOrganizationAlreadyCreatedError,
  OrganizationNotFoundError,
  OrganizationNotOwnerError,
  OrganizationOwnerNotMemberError,
} from './organization.error';

import { OrganizationService } from './organization.service';

import {
  OrganizationCreateOneBodyDTO,
  OrganizationReadManyQueryDTO,
  OrganizationTransferOneBodyDTO,
  OrganizationUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  OrganizationCreateBootstrapResponseDTO,
  OrganizationCreateOneResponseDTO,
  OrganizationReadManyResponseDTO,
  OrganizationReadBootstrapStatusResponseDTO,
  OrganizationReadOneResponseDTO,
  OrganizationTransferOneResponseDTO,
  OrganizationUpdateOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';
import { AnyOrganization } from '../../common/organization/organization-scope';

// Grants decide which actions can be called (the guard), and the service's
// permission recipe decides which organizations they reach: only rows in an
// organization where the caller holds the grant are found (Trello RF4uCiqn).
//
// The bootstrap routes work during first run only. Anyone logged in can
// create an organization and gets `*` in it. Listing them shows the ones
// where the caller holds organization.read.
@ApiTags('Organization')
@HasGrantResource('organization', {
  exclude: [
    'readBootstrapStatus',
    'createBootstrap',
    'createOne',
    'readMany',
    'transferOne',
  ],
})
// Organizations themselves: listing yours, creating one, managing one by
// its id. None of it runs inside one organization (Trello ejNdM3Ei).
@AnyOrganization()
@Controller({
  version: '1',
  path: 'organization',
})
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  // First run only: the first account (POST /v1/user/bootstrap logs it in)
  // names the organization. Refused once any organization exists. No grant
  // is needed, since nobody has any yet.
  @Get('bootstrap-status')
  @ApiOkResponse({ type: OrganizationReadBootstrapStatusResponseDTO })
  async readBootstrapStatus(): Promise<OrganizationReadBootstrapStatusResponseDTO> {
    const result = await this.organizationService.readBootstrapStatus();

    return new OrganizationReadBootstrapStatusResponseDTO({ result });
  }

  @Post('bootstrap')
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: OrganizationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: OrganizationCreateBootstrapResponseDTO })
  async createBootstrap(
    @Req() req: BaseRequest,
    @Body() body: OrganizationCreateOneBodyDTO,
  ): Promise<OrganizationCreateBootstrapResponseDTO> {
    try {
      const result = await this.organizationService.createBootstrap({
        userId: req.user.id,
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
    @Req() req: BaseRequest,
    @Query() query: OrganizationReadManyQueryDTO,
  ): Promise<OrganizationReadManyResponseDTO> {
    const { total, results } = await this.organizationService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new OrganizationReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: OrganizationReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationReadOneResponseDTO> {
    try {
      const result = await this.organizationService.readOne(callerOf(req), id);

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
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OrganizationUpdateOneBodyDTO,
  ): Promise<OrganizationUpdateOneResponseDTO> {
    try {
      const result = await this.organizationService.updateOne({
        caller: callerOf(req),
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

  // Owner only, checked by the service rather than a grant: giving away the
  // organization isn't something `*` alone should allow
  @Post(':id/transfer')
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: OrganizationTransferOneBodyDTO })
  @ApiOkResponse({ type: OrganizationTransferOneResponseDTO })
  @HttpCode(HttpStatus.OK)
  async transferOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OrganizationTransferOneBodyDTO,
  ): Promise<OrganizationTransferOneResponseDTO> {
    try {
      const result = await this.organizationService.transferOne({
        id,
        caller: callerOf(req),
        ownerUserId: body.ownerUserId,
      });

      return new OrganizationTransferOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof OrganizationNotOwnerError) {
        throw new ForbiddenException(error.message);
      }
      if (error instanceof OrganizationOwnerNotMemberError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  // No delete for now (Trello yZHpHevi): an organization owns configs, and
  // deleting one must clean them up first. Moving configs out comes first
  // (Trello pzE3AUCm).
}
