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
  OrganizationUserAlreadyExistsError,
  OrganizationUserInvalidError,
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

// Deliberately no permission checks yet: any logged-in user can manage any
// row here. Membership grants nothing until permissions exist, and this has
// to be locked down before it does (Trello j6DdErcE).
@ApiTags('Organization User')
@UseGuards(AuthorizationGuard)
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
  async deleteOne(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      await this.organizationUserService.deleteOne(id);
    } catch (error) {
      if (error instanceof OrganizationUserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
