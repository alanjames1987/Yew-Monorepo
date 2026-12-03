import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';

import { ApiOkResponse, ApiNoContentResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';

import { OauthClientService } from './oauth-client.service';

import { OauthClientNotFoundError } from './oauth-client.error';

import { OauthClientReadManyQueryDTO } from './dto/request.dto';

import {
  OauthClientReadManyResponseDTO,
  OauthClientReadOneResponseDTO,
} from './dto/response.dto';
import { BaseRequest } from '../../common/dto/requests';
import { callerOf } from '../../common/permission/caller';

// Management/revocation CRUD for registered clients - not where clients get
// created (that's POST /register, Dynamic Client Registration, a separate
// unauthenticated protocol endpoint - see oauth-flow.controller.ts). No
// PATCH - redirect_uris etc. are fixed at registration time.
@ApiTags('OAuth Client')
@UseGuards(AuthorizationGuard)
@HasGrantResource('oauthClient')
@Controller({
  version: '1',
  path: 'oauth-client',
})
export class OauthClientController {
  constructor(private readonly oauthClientService: OauthClientService) {}

  @Get()
  @ApiOkResponse({ type: OauthClientReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: OauthClientReadManyQueryDTO,
  ): Promise<OauthClientReadManyResponseDTO> {
    const { total, results } = await this.oauthClientService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new OauthClientReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: OauthClientReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<OauthClientReadOneResponseDTO> {
    try {
      const result = await this.oauthClientService.readOne(callerOf(req), id);
      return new OauthClientReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof OauthClientNotFoundError) {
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
      await this.oauthClientService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof OauthClientNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
