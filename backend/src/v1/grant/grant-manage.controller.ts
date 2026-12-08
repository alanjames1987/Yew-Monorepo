import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Post,
  Put,
  Query,
  Req,
  UnprocessableEntityException,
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

import { GrantPlace, GrantService } from './grant.service';
import { GrantNotMemberError, GrantPlaceNotFoundError } from './grant.error';

import { GrantPlaceQueryDTO, GrantUpdateManyBodyDTO } from './dto/request.dto';
import {
  GrantPreviewResponseDTO,
  GrantReadManyResponseDTO,
} from './dto/response.dto';

// Seeing and changing other people's grants (Trello 8rgMr2wW). Only `*`
// holders have grant.readMany and grant.updateMany for now.
@ApiTags('Grant')
@UseGuards(AuthorizationGuard)
@HasGrantResource('grant')
@Controller({
  version: '1',
  path: 'grant',
})
export class GrantManageController {
  constructor(private readonly grantService: GrantService) {}

  @Get()
  @ApiOkResponse({ type: GrantReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: GrantPlaceQueryDTO,
  ): Promise<GrantReadManyResponseDTO> {
    return this.handle(async () => {
      const results = await this.grantService.readMany(
        callerOf(req),
        this.place(query),
      );
      return new GrantReadManyResponseDTO({
        results,
        available: this.grantService.available(),
      });
    });
  }

  @Put()
  @ApiBody({ type: GrantUpdateManyBodyDTO })
  @ApiOkResponse({ type: GrantReadManyResponseDTO })
  @HasGrantAction('updateMany')
  async updateMany(
    @Req() req: BaseRequest,
    @Body() body: GrantUpdateManyBodyDTO,
  ): Promise<GrantReadManyResponseDTO> {
    return this.handle(async () => {
      const results = await this.grantService.updateMany({
        caller: callerOf(req),
        ...this.place(body),
        userId: body.userId,
        permissions: body.permissions,
      });
      return new GrantReadManyResponseDTO({
        results,
        available: this.grantService.available(),
      });
    });
  }

  // What someone would reach with these grants, before saving them
  @Post('preview')
  @ApiBody({ type: GrantUpdateManyBodyDTO })
  @ApiOkResponse({ type: GrantPreviewResponseDTO })
  @HasGrantAction('readMany')
  async preview(
    @Req() req: BaseRequest,
    @Body() body: GrantUpdateManyBodyDTO,
  ): Promise<GrantPreviewResponseDTO> {
    return this.handle(async () => {
      const reach = await this.grantService.preview({
        caller: callerOf(req),
        ...this.place(body),
        userId: body.userId,
        permissions: body.permissions,
      });
      return new GrantPreviewResponseDTO(reach);
    });
  }

  private place(value: GrantPlaceQueryDTO): GrantPlace {
    if (!value.organizationId === !value.teamId) {
      throw new BadRequestException(
        'Give exactly one of organizationId and teamId',
      );
    }
    return value.teamId
      ? { teamId: value.teamId }
      : { organizationId: value.organizationId };
  }

  private async handle<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof GrantPlaceNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof GrantNotMemberError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }
}
