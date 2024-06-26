import {
  Controller,
  Get,
  Param,
  Delete,
  Query,
  Req,
  HttpCode,
  NotFoundException,
  HttpStatus,
  Res,
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import { Response } from 'express';

// system libs

import { BaseRequest } from '../../dto/requests';

// config

import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} from '../../config/secrets';

// services

import { UserIntegrationGmailService } from './user-integration-gmail.service';

// DTOs

import { BaseOneResponseDTO } from '../../dto/responses';

import {
  UserIntegrationGmailReadManyQueryDTO,
  UserIntegrationGmailReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationGmailReadOneResponseDTO } from './dto/read-one.dto';

// TODO: move this to a service
import { OAuth2Client } from 'google-auth-library';

const oauth2Client = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);

@ApiTags('User Integration Gmail')
@Controller({
  version: '1',
  path: 'user-integration-gmail',
})
export class UserIntegrationGmailController {
  constructor(
    private readonly userIntegrationGmailService: UserIntegrationGmailService,
  ) {}

  @Get('create-one/start')
  @ApiQuery({ type: UserIntegrationGmailReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGmailReadManyResponseDTO })
  async connect(
    // @Req() req: BaseRequest,
    @Res() res: Response,
  ): Promise<void | any> {
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/plus.login', 'email'],
      redirect_uri: GOOGLE_REDIRECT_URI,
    });
    res.redirect(url);
  }

  @Get('create-one/complete')
  @ApiQuery({ type: UserIntegrationGmailReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGmailReadManyResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Query() query: any, // TODO: change this to a DTO
  ): Promise<UserIntegrationGmailReadManyResponseDTO | any> {
    const code = query.code;

    let record;

    try {
      const { tokens } = await oauth2Client.getToken({
        code: code as string,
        redirect_uri: GOOGLE_REDIRECT_URI,
      });

      record = await this.userIntegrationGmailService.createOne({
        user: req.user,
        dto: {
          idToken: tokens.id_token,
          tokenType: tokens.token_type,
          scope: tokens.scope,
          accessToken: tokens.access_token,
          // refreshToken: tokens.refresh_token,
          expiresAt: tokens.expiry_date,
        },
      });
    } catch (error) {
      console.error(error);
      // TODO: log the error
      // TODO: determine how we should handle this error
    }

    // TODO: redirect to a URL
    return new BaseOneResponseDTO({
      operation: 'createOne.userIntegrationGmail',
      result: {
        success: true,
      },
    });
  }

  @Get()
  @ApiQuery({ type: UserIntegrationGmailReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGmailReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationGmailReadManyQueryDTO,
  ): Promise<UserIntegrationGmailReadManyResponseDTO | any> {
    const { total, results } = await this.userIntegrationGmailService.readMany({
      user: req.user,
      dto: query,
    });

    return new UserIntegrationGmailReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: String })
  @ApiOkResponse({ type: UserIntegrationGmailReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<UserIntegrationGmailReadOneResponseDTO | any> {
    const result = await this.userIntegrationGmailService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserIntegrationGmailReadOneResponseDTO({
      result: result,
    });
  }

  @Delete(':id')
  @ApiParam({ name: 'id', type: String })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<void | any> {
    const result = await this.userIntegrationGmailService.deleteOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }
  }
}
