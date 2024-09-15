import {
  Inject,
  Controller,
  Get,
  Param,
  Query,
  Req,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import {
  EventPattern,
  Payload,
  Ctx,
  RmqContext,
  ClientProxy,
} from '@nestjs/microservices';

import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import { google } from 'googleapis';

import * as lodash from 'lodash';

// system libs

import { AuthorizationGuard } from '../../auth/authorization.guard';

import { BaseRequest } from '../../dto/requests';

// services

import { UserIntegrationGmailService } from '../user-integration-gmail/user-integration-gmail.service';

import { UserIntegrationGmailContentService } from './user-integration-gmail-content.service';

// DTOs

import {
  UserIntegrationGmailContentReadManyQueryDTO,
  UserIntegrationGmailContentReadManyResponseDTO,
} from './dto/content-read-many.dto';

import { UserIntegrationGmailContentReadOneResponseDTO } from './dto/content-read-one.dto';

// schemas

import { UserIntegrationGmailEntity } from './entities/user-integration-gmail.entity';

import { UserIntegrationGmailContentEntity } from './entities/user-integration-gmail-content.entity';

// payloads

import {
  USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE,
  UserIntegrationGmailContentGetContentPayload,
} from './payload/get-content.payload';

import {
  USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
  UserIntegrationGmailContentGetIdsPayload,
} from './payload/get-ids.payload';

@ApiTags('User Integration Gmail')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'user-integration-gmail-content',
})
export class UserIntegrationGmailContentController {
  constructor(
    private readonly userIntegrationGmailContentService: UserIntegrationGmailContentService,
  ) {}

  @Get()
  @ApiQuery({ type: UserIntegrationGmailContentReadManyQueryDTO })
  @ApiOkResponse({ type: UserIntegrationGmailContentReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationGmailContentReadManyQueryDTO,
  ): Promise<UserIntegrationGmailContentReadManyResponseDTO | any> {
    const { total, results } =
      await this.userIntegrationGmailContentService.readMany({
        user: req.user,
        dto: query,
      });

    return new UserIntegrationGmailContentReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: String })
  @ApiOkResponse({ type: UserIntegrationGmailContentReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') _id: string,
  ): Promise<UserIntegrationGmailContentReadOneResponseDTO | any> {
    const result = await this.userIntegrationGmailContentService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new UserIntegrationGmailContentReadOneResponseDTO({
      result: result,
    });
  }
}

@Controller()
export class UserIntegrationGmailContentListenerController {
  constructor(
    @Inject(USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE)
    private readonly userIntegrationGmailContentGetIdsClient: ClientProxy,
    @Inject(USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE)
    private readonly userIntegrationGmailContentGetContentClient: ClientProxy,

    // TODO: eventually use the service
    // TODO: but for now we are using the model for prototyping
    @InjectModel(UserIntegrationGmailEntity.name)
    private readonly userIntegrationGmailModel: Model<UserIntegrationGmailEntity>,
    @InjectModel(UserIntegrationGmailContentEntity.name)
    private readonly userIntegrationGmailContentModel: Model<UserIntegrationGmailContentEntity>,

    private readonly userIntegrationGmailService: UserIntegrationGmailService,
    private readonly userIntegrationGmailContentService: UserIntegrationGmailContentService,
  ) {}

  // trigger: this event is triggered when a user creates a UserIntegrationGmailContent record
  // trigger: it is also triggered on a cron job every 15 minutes

  // summary:
  // the function gets the access token and refresh token from the database
  //   these tokens are refreshed by a cron job every 15 minutes so they are always up to date
  // the function uses the Gmail API to get a paginated list of email ids
  // the function then checks if all ids found are already in the database
  //   if they are then no more processing is needed since we have all the ids already
  // for each id a userIntegrationGmailContent.getContent task is created
  // if a nextPageToken exists in the response
  //   then a userIntegrationGmailContent.getIds task is created to get the next page of ids
  @EventPattern(USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE)
  async getIds(
    @Ctx() context: RmqContext,
    @Payload() data: UserIntegrationGmailContentGetIdsPayload,
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    // TODO: add validation for the payload
    const { userId, integrationId, nextPageToken } = data;

    console.log(data);

    // get the accessToken and refreshToken from the database
    const resultIntegration = await this.userIntegrationGmailService.readOne({
      _id: integrationId,
      user: {
        _id: userId,
      },
    });

    if (!resultIntegration) {
      // TODO: determine if this is the right error
      throw new NotFoundException(
        `user integration gmail record with id ${integrationId} not found`,
      );
    }

    console.log(resultIntegration);

    // create the Google oAuth2 client
    const oAuth2Client = new google.auth.OAuth2();

    // set the access token and refresh token in the Gmail API client for this specific user
    oAuth2Client.setCredentials({
      access_token: resultIntegration.accessToken,
      refresh_token: resultIntegration.refreshToken,
    });

    // create the Gmail API client
    const gmailClient = google.gmail({
      version: 'v1',
      auth: oAuth2Client,
    });

    // create the query to send to the Gmail API
    // set the userId to 'me' to get the emails of the user
    // set the maxResults to 500 to get as many emails as possible
    const query: any = {};
    query.userId = 'me';
    query.maxResults = 500;

    if (nextPageToken) {
      query.nextPageToken = nextPageToken;
    }

    // get the emails from the Gmail API
    const response = await gmailClient.users.messages.list(query);

    console.log(response.data);

    return;

    const messageIds = response.data.messages.map((message) => message.id);

    // check if all the ids are already in the database

    const records = await this.userIntegrationGmailContentModel.find({
      // TODO: possible rename this feature to something more descriptive
      externalId: {
        $in: messageIds,
      },
    });

    const foundIds = records.map((record) => record._id + '');

    // if all ids are found then no more processing is needed
    if (foundIds.length === messageIds.length) {
      channel.ack(message);
      return;
    }

    const diffIds = lodash.difference(messageIds, foundIds);

    // TODO: use a correct datatype for the payload
    const payload: any = {};
    payload.userId = userId;
    payload.integrationId = integrationId;
    payload.nextPageToken = '';

    if (response.data.nextPageToken) {
      payload.nextPageToken = response.data.nextPageToken;

      //  send each id to the the queue to start the processing
      this.userIntegrationGmailContentGetIdsClient.emit(
        USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
        new UserIntegrationGmailContentGetIdsPayload(payload),
      );
    }

    // for each id create a userIntegrationGmailContent.getContent task
    for (const id of diffIds) {
      this.userIntegrationGmailContentGetContentClient.emit(
        USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE,
        new UserIntegrationGmailContentGetContentPayload({
          userId: userId,
          integrationId: integrationId,
          messageId: id,
        }),
      );
    }

    channel.ack(message);
  }

  // this event is triggered when the userIntegrationGmailContent.getContent event finds an id
  // this event uses the Gmail API to get the content of the email by its id
  // once the content is pulled from the Gmail API the event writes the content to the database
  // if the access token is expired it will refresh the token with the refresh token
  // and then update the integration record with the new access token and refresh token
  // no additional events are created
  @EventPattern(USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE)
  async getContent(@Ctx() context: RmqContext, @Payload() data: any) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    console.log('Received channel:', channel);
    console.log('Received message:', message);
    console.log('Received data:', data);
  }
}
