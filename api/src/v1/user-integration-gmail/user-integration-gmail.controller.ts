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

// TODO: move this to a DTO file
class UserIntegrationGmailGetIdsPayload {
  public userId: string;
  public integrationId: string;
  public pageToken: string;
}

// TODO: move this to a DTO file
class UserIntegrationGmailGetContentPayload {
  public userId: string;
  public integrationId: string;
  public messageId: string;
}

@Controller()
export class UserIntegrationGmailListenerController {
  private oAuth2Client: any;
  private gmailClient: any;

  constructor(
    @Inject('RABBITMQ_SERVICE') private readonly queueClient: ClientProxy,
    private readonly userIntegrationGmailService: UserIntegrationGmailService,
  ) {
    // create the Google oAuth2 client
    this.oAuth2Client = new google.auth.OAuth2();

    // create the Gmail API client
    this.gmailClient = google.gmail({
      version: 'v1',
      auth: this.oAuth2Client,
    });
  }

  // this event is triggered when a user creates a UserIntegrationGmail record
  // it is also triggered on a cron job every 15 minutes
  // this event uses the Gmail API to get a paginated list of email ids
  // if a pageToken exists in the response
  // then event creates a new userIntegrationGmail.getIds task to get the next page of ids
  // at each step the function gets the access token and refresh token from the database
  // if the access token is expired it will refresh the token with the refresh token
  // and then update the integration record with the new access token and refresh token
  // it will also check if all ids found are already in the database
  // if they are then no more events are created since we have all the ids already
  // then event finishes by creating a userIntegrationGmail.getContent task for each id that it found
  @EventPattern('userIntegrationGmail.getIds')
  async getIds(
    @Ctx() context: RmqContext,
    @Payload() data: UserIntegrationGmailGetIdsPayload,
  ) {
    const { userId, integrationId, pageToken } = data;

    // get the accessToken and refreshToken from the database
    const resultIntegration = await this.userIntegrationGmailService.readOne({
      user: userId,
      _id: integrationId,
    });

    // set the access token and refresh token in the Gmail API client for this specific user
    this.oAuth2Client.setCredentials({
      access_token: resultIntegration.accessToken,
      refresh_token: resultIntegration.refreshToken,
    });

    // create the query to send to the Gmail API
    // set the userId to 'me' to get the emails of the user
    // set the maxResults to 500 to get as many emails as possible
    const query: any = {};
    query.userId = 'me';
    query.maxResults = 500;

    if (pageToken) {
      query.pageToken = pageToken;
    }

    // get the emails from the Gmail API
    const response = await this.gmailClient.users.messages.list(query);

    const messageIds = response.data.messages.map((message) => message.id);

    // check if all the ids are already in the database

    // TODO: user a correct datatype for the DTO
    const dto: any = {};
    dto.userId = userId;
    dto.inIds = messageIds;

    // use the userGmail service or whatever I call it

    // create gmail.getMessages tasks for each message

    // await this.channel.sendToQueue(this.queue, task.toBuffer());
  }

  // this event is triggered when the userIntegrationGmail.getContent event finds an id
  // this event uses the Gmail API to get the content of the email by its id
  // once the content is pulled from the Gmail API the event writes the content to the database
  // if the access token is expired it will refresh the token with the refresh token
  // and then update the integration record with the new access token and refresh token
  // no additional events are created
  @EventPattern('userIntegrationGmail.getContent')
  async getContent(
    @Ctx() context: RmqContext,
    @Payload() data: UserIntegrationGmailGetContentPayload,
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    console.log('Received channel:', channel);
    console.log('Received message:', message);
    console.log('Received data:', data);
  }
}
