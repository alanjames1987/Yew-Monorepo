import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
  Req,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';

import {
  OrganizationUserAlreadyExistsError,
  OrganizationUserInvalidError,
  OrganizationUserNotFoundError,
  OrganizationUserOwnerError,
} from './organization-user.error';

import { OrganizationUserService } from './organization-user.service';

import {
  OrganizationUserCreateOneBodyDTO,
  OrganizationUserReadManyQueryDTO,
} from './dto/request.dto';

import {
  OrganizationUserCreateOneResponseDTO,
  OrganizationUserReadManyResponseDTO,
  OrganizationUserReadOneResponseDTO,
} from './dto/response.dto';
import { BaseRequest } from '../../common/dto/requests';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';

// Grants decide which actions can be called (the guard), and the service's
// permission recipe decides which organizations they reach: only rows in an
// organization where the caller holds the grant are found (Trello RF4uCiqn).
@ApiTags('Organization User')
@UseGuards(AuthorizationGuard)
@HasGrantResource('organizationUser')
@Controller({
  version: '1',
  path: 'organization-user',
})
export class OrganizationUserController {
  constructor(
    private readonly organizationUserService: OrganizationUserService,
  ) {}

  @Post()
  @ApiBody({ type: OrganizationUserCreateOneBodyDTO })
  @ApiCreatedResponse({ type: OrganizationUserCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: OrganizationUserCreateOneBodyDTO,
  ): Promise<OrganizationUserCreateOneResponseDTO> {
    try {
      const result = await this.organizationUserService.createOne({
        caller: callerOf(req),
        organizationId: activeOrganizationId(callerOf(req)),
        ...body,
      });

      return new OrganizationUserCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationUserAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      if (error instanceof OrganizationUserInvalidError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: OrganizationUserReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OrganizationUserReadManyQueryDTO,
  ): Promise<OrganizationUserReadManyResponseDTO> {
    const { total, results } = await this.organizationUserService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new OrganizationUserReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: OrganizationUserReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationUserReadOneResponseDTO> {
    try {
      const result = await this.organizationUserService.readOne(
        callerOf(req),
        id,
      );

      return new OrganizationUserReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OrganizationUserNotFoundError) {
        throw new NotFoundException(error.message);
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
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    try {
      await this.organizationUserService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof OrganizationUserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof OrganizationUserOwnerError) {
        throw new ConflictException({
          message: error.message,
          code: 'ORGANIZATION_OWNER',
        });
      }
      throw error;
    }
  }
}
