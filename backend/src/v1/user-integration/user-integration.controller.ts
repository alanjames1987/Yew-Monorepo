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

import { FRONTEND_URL } from '../../common/config/secrets';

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
} from './dto/response.dto';

@ApiTags('User Integration')
@Controller({
  version: '1',
  path: 'user-integration',
})
export class UserIntegrationController {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Post()
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: UserIntegrationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserIntegrationCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserIntegrationCreateOneBodyDTO,
  ): Promise<UserIntegrationCreateOneResponseDTO> {
    try {
      const result = await this.userIntegrationService.createOne({
        user: req.user,
        userId: body.userId,
        integrationId: body.integrationId, // TODO: do we have an integrationId?
        integrationDomain: body.integrationDomain,
        credentials: body.credentials,
        config: body.config,
        meta: body.meta,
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
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: UserIntegrationReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationReadManyQueryDTO,
  ): Promise<UserIntegrationReadManyResponseDTO> {
    const { total, results } = await this.userIntegrationService.readMany({
      user: req.user,
      ...query
    });

    return new UserIntegrationReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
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
  @UseGuards(AuthorizationGuard)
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
        ...body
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
  @UseGuards(AuthorizationGuard)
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

  /**
   * Initiate OAuth authorization flow
   * GET /v1/user-integration/oauth/:integration/authorize
   */
  @Get('oauth/:integration/authorize')
  async authorize(
    @Param('integration') integration: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    try {
      // TEMPORARY: Hardcode userId for testing without auth
      // TODO: Remove this once frontend auth is implemented
      // INSTRUCTIONS: Replace 'REPLACE_WITH_ACTUAL_USER_UUID' with the UUID from:
      //   POST /v1/user { "name": "Test User", "email": "test@example.com", "password": "test123" }
      // See OAUTH_TESTING.md for complete testing instructions
      const userId = '587fc557-1236-41c3-84b1-7f763a5a72b6';
      req.session.userId = userId;

      // Generate authorization URL
      const authUrl =
        await this.userIntegrationService.authorize(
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
        `${frontendUrl}/integration/error?reason=authorization_failed&message=${encodeURIComponent(error.message)}`,
      );
    }
  }

  /**
   * Handle OAuth callback from provider
   * GET /v1/user-integration/oauth/:integration/callback
   */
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
        `${frontendUrl}/integration/error?reason=${error === 'access_denied' ? 'access_denied' : 'oauth_error'}`,
      );
    }

    // Validate required parameters
    if (!code || !state) {
      const frontendUrl = FRONTEND_URL;
      return res.redirect(
        `${frontendUrl}/integration/error?reason=missing_parameters`,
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
