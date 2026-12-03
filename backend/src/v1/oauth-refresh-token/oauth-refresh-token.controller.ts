import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiOkResponse, ApiNoContentResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { OauthRefreshTokenService } from './oauth-refresh-token.service';

import { OauthRefreshTokenNotFoundError } from './oauth-refresh-token.error';

import { OauthRefreshTokenReadManyQueryDTO } from './dto/request.dto';

import {
  OauthRefreshTokenReadManyResponseDTO,
  OauthRefreshTokenReadOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

// Management/revocation CRUD - not where tokens are issued or rotated
// (that's POST /oauth/token - see oauth-flow.controller.ts). No PATCH, no
// POST - the token value itself is never accepted or returned here.
@ApiTags('OAuth Refresh Token')
@UseGuards(AuthorizationGuard)
@HasGrantResource('oauthRefreshToken')
@Controller({
  version: '1',
  path: 'oauth-refresh-token',
})
export class OauthRefreshTokenController {
  constructor(
    private readonly oauthRefreshTokenService: OauthRefreshTokenService,
  ) {}

  @Get()
  @ApiOkResponse({ type: OauthRefreshTokenReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OauthRefreshTokenReadManyQueryDTO,
  ): Promise<OauthRefreshTokenReadManyResponseDTO> {
    const { total, results } = await this.oauthRefreshTokenService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new OauthRefreshTokenReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: OauthRefreshTokenReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<OauthRefreshTokenReadOneResponseDTO> {
    try {
      const result = await this.oauthRefreshTokenService.readOne(
        callerOf(req),
        id,
      );
      return new OauthRefreshTokenReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OauthRefreshTokenNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('deleteOne')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.oauthRefreshTokenService.revokeOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof OauthRefreshTokenNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
