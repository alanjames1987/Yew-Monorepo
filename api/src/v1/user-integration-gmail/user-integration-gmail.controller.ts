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

import {
  EventPattern,
  Payload,
  Ctx,
  RmqContext,
  ClientProxy,
} from '@nestjs/microservices';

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

// DTOs

import { BaseOneResponseDTO } from '../../dto/responses';

import {
  UserIntegrationGmailReadManyQueryDTO,
  UserIntegrationGmailReadManyResponseDTO,
} from './dto/read-many.dto';

import { UserIntegrationGmailReadOneResponseDTO } from './dto/read-one.dto';

// TODO: move this to a service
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
    @Inject('RABBITMQ_SERVICE') private readonly queueClient: ClientProxy,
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

    try {
      const { tokens } = await googleOAuth2Client.getToken({
        code: code,
        redirect_uri: GOOGLE_REDIRECT_URI,
      });

      await this.userIntegrationGmailService.createOne({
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
    } catch (error) {
      // TODO: log the error
      console.error(error);
      // TODO: determine how we should handle this error
    }

    // send the message to the the queue to start the integration
    // TODO: determine the name of the queue
    // TODO: should it be the name of the event
    this.queueClient.emit('userIntegrationGmail.start', {
      userId: req.user._id,
      // TODO: determine the other fields
    });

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

@Controller()
export class UserIntegrationGmailListenerController {
  constructor(
    @Inject('RABBITMQ_SERVICE') private readonly queueClient: ClientProxy,
  ){}

  // this event is triggered when a user adds access to a gmail account to their account
  // the purpose of this event is to get ids of the emails
  // if a page is provided a new userIntegrationGmail.getIds task will be created
  // this which will then get more ids from the gmail account
  // at each step the function checks if the ids are already in the database
  // once it finds an id that is in the database no more events are created
  // this is because we step backwards through the emails
  // so once an id is found it means we have gotten all previous ids
  // this event also creates a userIntegrationGmail.getContent task for each id that it found
  @EventPattern('userIntegrationGmail.getIds')
  async getIds(
    @Ctx() context: RmqContext,
    @Payload() data: any, // TODO: replace this with a custom DTO
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    console.log('Received message:', data);
  }

  // this event is when the userIntegrationGmail.getContent finds an id
  // the purpose of this event is to get the content of the email by its id
  // once the content is found the event writes the content to the database
  // no other events are createe
  @EventPattern('userIntegrationGmail.getContent')
  async getContent(
    @Ctx() context: RmqContext,
    @Payload() data: any, // TODO: replace this with a custom DTO
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    console.log('Received message:', data);
  }
}
