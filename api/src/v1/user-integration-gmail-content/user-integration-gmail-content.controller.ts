// import {
//   Inject,
//   Controller,
//   Get,
//   Param,
//   Query,
//   Req,
//   NotFoundException,
//   UseGuards,
// } from '@nestjs/common';

// import {
//   EventPattern,
//   Payload,
//   Ctx,
//   RmqContext,
//   ClientProxy,
// } from '@nestjs/microservices';

// import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

// import { google } from 'googleapis';

// // system libs

// import { AuthorizationGuard } from '../../auth/authorization.guard';

// import { BaseRequest } from '../../dto/requests';

// // services

// import { UserIntegrationGmailService } from '../user-integration-gmail/user-integration-gmail.service';

// import { UserIntegrationGmailContentService } from './user-integration-gmail-content.service';

// // DTOs

// import {
//   UserIntegrationGmailContentReadManyQueryDTO,
//   UserIntegrationGmailContentReadManyResponseDTO,
// } from './dto/read-many.dto';

// import { UserIntegrationGmailContentReadOneResponseDTO } from './dto/read-one.dto';

// // payloads

// import {
//   USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE,
//   UserIntegrationGmailContentGetContentPayload,
// } from '.././user-integration-gmail-content/payload/get-content.payload';

// import {
//   USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
//   UserIntegrationGmailContentGetIdsPayload,
// } from '.././user-integration-gmail-content/payload/get-ids.payload';

// @ApiTags('User Integration Gmail')
// @UseGuards(AuthorizationGuard)
// @Controller({
//   version: '1',
//   path: 'user-integration-gmail-content',
// })
// export class UserIntegrationGmailContentController {
//   constructor(
//     private readonly userIntegrationGmailService: UserIntegrationGmailService,
//     private readonly userIntegrationGmailContentService: UserIntegrationGmailContentService,
//   ) {}

//   @Get()
//   @ApiQuery({ type: UserIntegrationGmailContentReadManyQueryDTO })
//   @ApiOkResponse({ type: UserIntegrationGmailContentReadManyResponseDTO })
//   async readMany(
//     @Req() req: BaseRequest,
//     @Query() query: UserIntegrationGmailContentReadManyQueryDTO,
//   ): Promise<UserIntegrationGmailContentReadManyResponseDTO | any> {
//     const { total, results } =
//       await this.userIntegrationGmailContentService.readMany({
//         user: req.user,
//         dto: query,
//       });

//     return new UserIntegrationGmailContentReadManyResponseDTO({
//       query: query,
//       total: total,
//       results: results,
//     });
//   }

//   @Get(':id')
//   @ApiParam({ name: 'id', type: String })
//   @ApiOkResponse({ type: UserIntegrationGmailContentReadOneResponseDTO })
//   async readOne(
//     @Req() req: BaseRequest,
//     @Param('id') _id: string,
//   ): Promise<UserIntegrationGmailContentReadOneResponseDTO | any> {
//     const result = await this.userIntegrationGmailContentService.readOne({
//       user: req.user,
//       _id: _id,
//     });

//     if (!result) {
//       throw new NotFoundException(`record with id ${_id} not found`);
//     }

//     return new UserIntegrationGmailContentReadOneResponseDTO({
//       result: result,
//     });
//   }
// }

// @Controller()
// export class UserIntegrationGmailContentListenerController {
//   private oAuth2Client: any;
//   private gmailClient: any;

//   constructor(
//     @Inject(USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE) private readonly queueClient: ClientProxy,
//     private readonly userIntegrationGmailService: UserIntegrationGmailService,
//     private readonly userIntegrationGmailContentService: UserIntegrationGmailContentService,
//   ) {
//     // create the Google oAuth2 client
//     this.oAuth2Client = new google.auth.OAuth2();

//     // create the Gmail API client
//     this.gmailClient = google.gmail({
//       version: 'v1',
//       auth: this.oAuth2Client,
//     });
//   }

//   // this event is triggered when a user creates a UserIntegrationGmailContent record
//   // it is also triggered on a cron job every 15 minutes
//   // this event uses the Gmail API to get a paginated list of email ids
//   // if a pageToken exists in the response
//   // then event creates a new userIntegrationGmailContent.getIds task to get the next page of ids
//   // at each step the function gets the access token and refresh token from the database
//   // if the access token is expired it will refresh the token with the refresh token
//   // and then update the integration record with the new access token and refresh token
//   // it will also check if all ids found are already in the database
//   // if they are then no more events are created since we have all the ids already
//   // then event finishes by creating a userIntegrationGmailContent.getContent task for each id that it found
//   @EventPattern(USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE)
//   async getIds(
//     @Ctx() context: RmqContext,
//     @Payload() data: UserIntegrationGmailContentGetIdsPayload,
//   ) {
//     const { userId, integrationId, pageToken } = data;

//     // get the accessToken and refreshToken from the database
//     const resultIntegration = await this.userIntegrationGmailService.readOne({
//       user: userId,
//       _id: integrationId,
//     });

//     // set the access token and refresh token in the Gmail API client for this specific user
//     this.oAuth2Client.setCredentials({
//       access_token: resultIntegration.accessToken,
//       refresh_token: resultIntegration.refreshToken,
//     });

//     // create the query to send to the Gmail API
//     // set the userId to 'me' to get the emails of the user
//     // set the maxResults to 500 to get as many emails as possible
//     const query: any = {};
//     query.userId = 'me';
//     query.maxResults = 500;

//     if (pageToken) {
//       query.pageToken = pageToken;
//     }

//     // get the emails from the Gmail API
//     const response = await this.gmailClient.users.messages.list(query);

//     const messageIds = response.data.messages.map((message) => message.id);

//     // check if all the ids are already in the database

//     // TODO: user a correct datatype for the DTO
//     const dto: any = {};
//     dto.userId = userId;
//     dto.inIds = messageIds;

//     // use the userGmail service or whatever I call it

//     // create gmail.getMessages tasks for each message

//     // await this.channel.sendToQueue(this.queue, task.toBuffer());
//   }

//   // this event is triggered when the userIntegrationGmailContent.getContent event finds an id
//   // this event uses the Gmail API to get the content of the email by its id
//   // once the content is pulled from the Gmail API the event writes the content to the database
//   // if the access token is expired it will refresh the token with the refresh token
//   // and then update the integration record with the new access token and refresh token
//   // no additional events are created
//   @EventPattern(USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE)
//   async getContent(
//     @Ctx() context: RmqContext,
//     @Payload() data: UserIntegrationGmailContentGetContentPayload,
//   ) {
//     const channel = context.getChannelRef();
//     const message = context.getMessage();

//     console.log('Received channel:', channel);
//     console.log('Received message:', message);
//     console.log('Received data:', data);
//   }
// }
