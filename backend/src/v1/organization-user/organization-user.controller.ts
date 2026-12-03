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
  OrganizationUserLastMemberError,
  OrganizationUserNotFoundError,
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

// Grants decide which actions can be called, but not yet which
// organizations or teams they reach: anyone with the grant can act on any
// row here (Trello jvDLQgTu).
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
  @HasGrantAction('createOne')
  async createOne(
    @Body() body: OrganizationUserCreateOneBodyDTO,
  ): Promise<OrganizationUserCreateOneResponseDTO> {
    try {
      const result = await this.organizationUserService.createOne(body);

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
  @HasGrantAction('readMany')
  async readMany(
    @Query() query: OrganizationUserReadManyQueryDTO,
  ): Promise<OrganizationUserReadManyResponseDTO> {
    const { total, results } =
      await this.organizationUserService.readMany(query);

    return new OrganizationUserReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: OrganizationUserReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationUserReadOneResponseDTO> {
    try {
      const result = await this.organizationUserService.readOne(id);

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
  @HasGrantAction('deleteOne')
  async deleteOne(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      await this.organizationUserService.deleteOne(id);
    } catch (error) {
      if (error instanceof OrganizationUserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof OrganizationUserLastMemberError) {
        throw new ConflictException({
          message: error.message,
          code: 'LAST_ORGANIZATION_MEMBER',
        });
      }
      throw error;
    }
  }
}
