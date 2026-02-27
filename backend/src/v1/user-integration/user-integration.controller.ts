import {
  Body,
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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';

import { BaseRequest } from '../../common/dto/requests';

import { FRONTEND_URL, NODE_ENV } from '../../common/config/secrets';

import { UserIntegrationService } from './user-integration.service';

import {
  UserIntegrationNotFoundError,
  UserIntegrationAlreadyExistsError,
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
  UserIntegrationDebugReadManyPollingDueResponseDTO,
  UserIntegrationReauthUrlResponseDTO,
} from './dto/response.dto';

import { UserIntegrationSyncStatus } from './entities/user-integration.entity';

@ApiTags('User Integration')
@UseGuards(AuthorizationGuard)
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
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserIntegrationCreateOneBodyDTO,
  ): Promise<UserIntegrationCreateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.createOne({
        user: req.user,
        userId: req.user.id,
        integrationId: body.integrationId, // TODO: do we have an integrationId?
        integrationDomain: body.integrationDomain,
        credentials: body.credentials,
        config: body.config,
        meta: body.meta,
        pollIntervalMinutes: body.pollIntervalMinutes,
        status: body.status,
      });

      return new UserIntegrationCreateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserIntegrationAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiQuery({ type: UserIntegrationReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationReadManyQueryDTO,
  ): Promise<UserIntegrationReadManyResponseDTO> {
    const { total, results } = await this.userIntegrationService.readMany({
      user: req.user,
      ...query,
    });

    return new UserIntegrationReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
    });
  }

  @Get('debug/polling-due')
  @ApiOkResponse({ type: UserIntegrationDebugReadManyPollingDueResponseDTO })
  async debugReadManyPollingDue(
    @Req() req: BaseRequest,
  ): Promise<UserIntegrationDebugReadManyPollingDueResponseDTO> {
    // Check environment - return 404 if not development
    if (NODE_ENV !== 'development') {
      throw new NotFoundException(
        'This endpoint is only available in development mode',
      );
    }

    // Call service method
    const { query, total, results } =
      await this.userIntegrationService.debugReadManyPollingDue();

    return new UserIntegrationDebugReadManyPollingDueResponseDTO({
      query,
      pagination: { total },
      results,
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
  async getReauthUrl(
    @Req() req: any, // Use 'any' to access session
    @Param('id') id: string,
  ): Promise<UserIntegrationReauthUrlResponseDTO> {
    try {
      // Fetch the user integration to verify ownership and get domain
      const integration = await this.userIntegrationService.readOne({
        user: req.user,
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
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationReadOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.readOne({
        user: req.user,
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
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: UserIntegrationUpdateOneBodyDTO,
  ): Promise<UserIntegrationUpdateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.updateOne({
        user: req.user,
        id,
        credentials: body.credentials,
        config: body.config,
        meta: body.meta,
        pollIntervalMinutes: body.pollIntervalMinutes,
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
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.userIntegrationService.deleteOne({
        user: req.user,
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
  async authorize(
    @Param('integration') integration: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    try {
      const userId = req.session.userId;

      // Generate authorization URL
      const authUrl = await this.userIntegrationService.authorize(
        integration,
        userId,
        req.session,
      );

      // return res.send(authUrl);

      // Redirect to OAuth provider
      return res.redirect(authUrl);
    } catch (error: any) {
      // On error, redirect to frontend error page
      const frontendUrl = FRONTEND_URL;
      return res.redirect(
        `${frontendUrl}/#/integration?error=true&reason=authorization_failed&message=${encodeURIComponent(error.message)}`,
      );
    }
  }

  @Get('oauth/:integration/callback')
  async callback(
    @Param('integration') integration: string,
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    // Handle user denial or OAuth errors
    if (error) {
      const frontendUrl = FRONTEND_URL;
      return res.redirect(
        `${frontendUrl}/#/integration?error=true&reason=${error === 'access_denied' ? 'access_denied' : 'oauth_error'}`,
      );
    }

    // Validate required parameters
    if (!code || !state) {
      const frontendUrl = FRONTEND_URL;
      return res.redirect(
        `${frontendUrl}/#/integration?error=true&reason=missing_parameters`,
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
