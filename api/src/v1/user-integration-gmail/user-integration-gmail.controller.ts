import {
  Inject,
  Controller,
  Get,
  Param,
  Delete,
  Query,
  Req,
  Res,
  HttpCode,
  NotFoundException,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';

import { ClientProxy } from '@nestjs/microservices';

import {
  ApiOkResponse,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { Response } from 'express';

// system libs

import { AuthorizationGuard } from '../../auth/authorization.guard';

import { BaseRequest } from '../../dto/requests';

// config

import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} from '../../config/secrets';

// services

import { UserIntegrationGmailService } from './user-integration-gmail.service';

// queues

import { USER_INTEGRATION_GMAIL_QUEUE } from '../user-integration-gmail-content/queue/user-integration-gmail.queue';

// DTOs

import { BaseOneResponseDTO } from '../../dto/responses';

import {
  UserIntegrationGmailReadManyQueryDTO,
  UserIntegrationGmailReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationGmailReadOneResponseDTO } from './dto/read-one.dto';

// payloads

// TODO: move this to a service
// or put it in the constructor
// unknown now
import { google } from 'googleapis';
const googleOAuth2Client = new google.auth.OAuth2(
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
);

@ApiTags('User Integration Gmail')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'user-integration-gmail',
})
export class UserIntegrationGmailController {
  constructor(
    @Inject(USER_INTEGRATION_GMAIL_QUEUE)
    private readonly queueClient: ClientProxy,
    private readonly userIntegrationGmailService: UserIntegrationGmailService,
  ) {}

  @Get('create-one/start')
  @ApiResponse({
    status: 301,
  })
  async createOneStart(
    // @Req() req: BaseRequest,
    @Res() res: Response,
  ): Promise<void | any> {
    const url = googleOAuth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/plus.login', 'email'],
      redirect_uri: GOOGLE_REDIRECT_URI,
    });
    res.redirect(url);
  }

  @Get('create-one/complete')
  @ApiQuery({ type: Object }) // TODO: change this to a custom DTO
  @ApiOkResponse({ type: BaseOneResponseDTO })
  async createOneComplete(
    @Req() req: BaseRequest, // TODO: change this to a custom DTO
    @Query() query: any, // TODO: change this to a custom DTO
  ): Promise<BaseOneResponseDTO> {
    const code = query.code;

    let tokens;

    try {
      const values = await googleOAuth2Client.getToken({
        code: code,
        redirect_uri: GOOGLE_REDIRECT_URI,
      });

      tokens = values.tokens;
    } catch (error) {
      // TODO: log the error
      console.error(error);
      // TODO: determine how we should handle this error
    }

    // save the integration record
    const record = await this.userIntegrationGmailService.createOne({
      user: req.user,
      dto: {
        idToken: tokens.id_token,
        tokenType: tokens.token_type,
        scope: tokens.scope,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: tokens.expiry_date,
      },
    });

    // send the message to the the queue to start the processing
    // this.queueClient.emit(
    //   USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
    //   new UserIntegrationGmailContentGetIdsPayload({
    //     userId: req.user._id,
    //     integrationId: record._id,
    //     pageToken: '',
    //   }),
    // );

    // TODO: potentially redirect to a URL
    // TODO: change this to a custom DTO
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
