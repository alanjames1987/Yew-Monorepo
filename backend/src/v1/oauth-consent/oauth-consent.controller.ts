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

import { OauthConsentService } from './oauth-consent.service';

import { OauthConsentNotFoundError } from './oauth-consent.error';

import { OauthConsentReadManyQueryDTO } from './dto/request.dto';

import {
  OauthConsentReadManyResponseDTO,
  OauthConsentReadOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

// Management/revocation CRUD for persistent consent grants - not where
// consent is created (that's the authorize flow's consent page - see
// oauth-flow.controller.ts). No PATCH.
@ApiTags('OAuth Consent')
@UseGuards(AuthorizationGuard)
@HasGrantResource('oauthConsent')
@Controller({
  version: '1',
  path: 'oauth-consent',
})
export class OauthConsentController {
  constructor(private readonly oauthConsentService: OauthConsentService) {}

  @Get()
  @ApiOkResponse({ type: OauthConsentReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OauthConsentReadManyQueryDTO,
  ): Promise<OauthConsentReadManyResponseDTO> {
    const { total, results } = await this.oauthConsentService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new OauthConsentReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: OauthConsentReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<OauthConsentReadOneResponseDTO> {
    try {
      const result = await this.oauthConsentService.readOne(callerOf(req), id);
      return new OauthConsentReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OauthConsentNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // Revoking consent cascades to every access/refresh token issued under
  // it - see OauthConsentService.deleteOne.
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('deleteOne')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.oauthConsentService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof OauthConsentNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
