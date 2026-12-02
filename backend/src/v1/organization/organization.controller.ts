import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import {
  OrganizationDefaultDeleteError,
  OrganizationNotFoundError,
} from './organization.error';

import { OrganizationService } from './organization.service';

import {
  OrganizationCreateOneBodyDTO,
  OrganizationReadManyQueryDTO,
  OrganizationUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  OrganizationCreateOneResponseDTO,
  OrganizationReadManyResponseDTO,
  OrganizationReadOneResponseDTO,
  OrganizationUpdateOneResponseDTO,
} from './dto/response.dto';

// Deliberately no permission checks yet: any logged-in user can manage any
// row here. Membership grants nothing until permissions exist, and this has
// to be locked down before it does (Trello j6DdErcE).
@ApiTags('Organization')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'organization',
})
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Post()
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

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async deleteOne(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      await this.organizationService.deleteOne(id);
    } catch (error) {
      if (error instanceof OrganizationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof OrganizationDefaultDeleteError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }
}
