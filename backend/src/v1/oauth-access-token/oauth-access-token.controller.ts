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

import { OauthAccessTokenService } from './oauth-access-token.service';

import { OauthAccessTokenNotFoundError } from './oauth-access-token.error';

import { OauthAccessTokenReadManyQueryDTO } from './dto/request.dto';

import {
  OauthAccessTokenReadManyResponseDTO,
  OauthAccessTokenReadOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

// Management/revocation CRUD - not where tokens are issued (that's
// POST /oauth/token - see oauth-flow.controller.ts). No PATCH, no POST -
// the token value itself is never accepted or returned here, only metadata.
@ApiTags('OAuth Access Token')
@UseGuards(AuthorizationGuard)
@HasGrantResource('oauthAccessToken')
@Controller({
  version: '1',
  path: 'oauth-access-token',
})
export class OauthAccessTokenController {
  constructor(
    private readonly oauthAccessTokenService: OauthAccessTokenService,
  ) {}

  @Get()
  @ApiOkResponse({ type: OauthAccessTokenReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OauthAccessTokenReadManyQueryDTO,
  ): Promise<OauthAccessTokenReadManyResponseDTO> {
    const { total, results } = await this.oauthAccessTokenService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new OauthAccessTokenReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: OauthAccessTokenReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<OauthAccessTokenReadOneResponseDTO> {
    try {
      const result = await this.oauthAccessTokenService.readOne(
        callerOf(req),
        id,
      );
      return new OauthAccessTokenReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OauthAccessTokenNotFoundError) {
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
      await this.oauthAccessTokenService.revokeOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof OauthAccessTokenNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
