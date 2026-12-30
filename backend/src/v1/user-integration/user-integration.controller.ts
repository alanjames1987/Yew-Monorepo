import {
  Body,
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';

import { BaseRequest } from '../../common/dto/requests';

import { FRONTEND_URL } from '../../common/config/secrets';

import { UserIntegrationService } from './user-integration.service';

import {
  UserIntegrationNotFoundError,
  UserIntegrationOAuthNotSupportedError,
  UserIntegrationAlreadyExistsError,
  UserIntegrationDomainNotFoundError,
} from './user-integration.error';

import {
  UserIntegrationReadManyQueryDTO,
  UserIntegrationCreateOneBodyDTO,
  UserIntegrationUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  UserIntegrationReadManyResponseDTO,
  UserIntegrationReadOneResponseDTO,
  UserIntegrationCreateOneResponseDTO,
  UserIntegrationUpdateOneResponseDTO,
  UserIntegrationReauthUrlResponseDTO,
} from './dto/response.dto';

import { UserIntegrationSyncStatus } from './entities/user-integration.entity';
import { callerOf } from '../../common/permission/caller';
import { AnyOrganization } from '../../common/organization/organization-scope';

@ApiTags('User Integration')
@UseGuards(AuthorizationGuard)
// Starting OAuth (authorize) needs createOne, and getting a re-authentication
// link needs updateOne. The OAuth callback is excluded: the provider
// redirects back to it mid-flow, authorize already checked the grant, and
// the state token ties it to that request. It still needs a login.
@HasGrantResource('userIntegration', { exclude: ['callback'] })
@Controller({
  version: '1',
  path: 'user-integration',
})
export class UserIntegrationController {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Post()
  @ApiBody({ type: UserIntegrationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserIntegrationCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserIntegrationCreateOneBodyDTO,
  ): Promise<UserIntegrationCreateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.createOne({
        caller: callerOf(req),
        userId: req.user.id,
        integrationDomain: body.integrationDomain,
        name: body.name,
        credentials: body.credentials,
        config: body.config,
        pollIntervalMinutes: body.pollIntervalMinutes,
      });

      return new UserIntegrationCreateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationDomainNotFoundError) {
        throw new BadRequestException(error.message);
      }
      if (error instanceof UserIntegrationAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: UserIntegrationReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationReadManyQueryDTO,
  ): Promise<UserIntegrationReadManyResponseDTO> {
    const { total, results } = await this.userIntegrationService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new UserIntegrationReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
    });
  }

  @Get(':id/reauth-url')
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiOkResponse({ type: UserIntegrationReauthUrlResponseDTO })
  @HasGrantAction('update')
  async getReauthUrl(
    @Req() req: any, // Use 'any' to access session
    @Param('id') id: string,
  ): Promise<UserIntegrationReauthUrlResponseDTO> {
    try {
      // Fetch the user integration (scoped to the caller's organization) and get domain
      const integration = await this.userIntegrationService.readOne({
        caller: callerOf(req),
        id,
      });

      // Optional: Verify integration is in REAUTH_REQUIRED state
      // (Allow reauth even if not in this state for flexibility)
      if (
        integration.syncStatus !== UserIntegrationSyncStatus.REAUTH_REQUIRED
      ) {
        // Log warning but allow - user might want to manually reauth
        // Alternatively, could throw BadRequestException here
      }

      // Use existing authorize() method to generate OAuth URL
      // This will create session.oauth with state, userId, integration domain
      const authUrl = await this.userIntegrationService.authorize(
        callerOf(req),
        integration.integrationDomain,
        req.session.userId,
        req.session,
      );

      // Add userIntegrationId to session to mark this as a reauth flow
      req.session.oauth.userIntegrationId = id;

      return new UserIntegrationReauthUrlResponseDTO({
        url: authUrl,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof UserIntegrationOAuthNotSupportedError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Get(':id')
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiOkResponse({ type: UserIntegrationReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationReadOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.readOne({
        caller: callerOf(req),
        id,
      });

      return new UserIntegrationReadOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({ type: UserIntegrationUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserIntegrationUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: UserIntegrationUpdateOneBodyDTO,
  ): Promise<UserIntegrationUpdateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.updateOne({
        caller: callerOf(req),
        id,
        name: body.name,
        credentials: body.credentials,
        config: body.config,
        pollIntervalMinutes: body.pollIntervalMinutes,
        syncStatus: body.syncStatus,
      });

      return new UserIntegrationUpdateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User integration unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.userIntegrationService.deleteOne({
        caller: callerOf(req),
        id,
      });
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get('oauth/:integration/authorize')
  @HasGrantAction('create')
  async authorize(
    @Param('integration') integration: string,
    @Query('name') name: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    try {
      const userId = req.session.userId;

      // Generate authorization URL. `name` (optional) is the user-supplied
      // integration name captured in the Add dialog; it is threaded through the
      // OAuth session so it can be applied when the integration is created in
      // the callback (OAuth integrations aren't created via the POST API).
      const authUrl = await this.userIntegrationService.authorize(
        callerOf(req),
        integration,
        userId,
        req.session,
        name,
      );

      // return res.send(authUrl);

      // Redirect to OAuth provider
      return res.redirect(authUrl);
    } catch (error: any) {
      // On error, redirect to frontend error page
      const frontendUrl = FRONTEND_URL;
      const organization = req.organizationId
        ? `&organizationId=${req.organizationId}`
        : '';
      return res.redirect(
        `${frontendUrl}/#/integration?error=true&reason=authorization_failed&message=${encodeURIComponent(error.message)}${organization}`,
      );
    }
  }

  // The provider redirects here with no organizationId: the flow's
  // organization is in the session (Trello ejNdM3Ei)
  @Get('oauth/:integration/callback')
  @AnyOrganization()
  async callback(
    @Param('integration') integration: string,
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    // Back to the organization the flow started in
    const organization = req.session?.oauth?.organizationId
      ? `&organizationId=${req.session.oauth.organizationId}`
      : '';

    // Handle user denial or OAuth errors
    if (error) {
      const frontendUrl = FRONTEND_URL;
      return res.redirect(
        `${frontendUrl}/#/integration?error=true&reason=${error === 'access_denied' ? 'access_denied' : 'oauth_error'}${organization}`,
      );
    }

    // Validate required parameters
    if (!code || !state) {
      const frontendUrl = FRONTEND_URL;
      return res.redirect(
        `${frontendUrl}/#/integration?error=true&reason=missing_parameters${organization}`,
      );
    }

    // Process the callback
    const result = await this.userIntegrationService.callback(
      integration,
      code,
      state,
      req.session,
    );

    // Redirect to appropriate frontend page
    return res.redirect(result.redirectUrl);
  }
}
