import * as dotenv from 'dotenv';

dotenv.config();

// this app module should be used in every test
// this module sets up the app correctly for testing
// we don't want to replicate this app module code in every test

import { Test, TestingModule } from '@nestjs/testing';

import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';

import { getModelToken } from '@nestjs/mongoose';

// mongoose

import * as mongoose from 'mongoose';
import { Model } from 'mongoose';

mongoose.set('autoIndex', process.env.MONGOOSE_AUTO_INDEX === 'TRUE');

// session

import { default as expressSession } from 'express-session';
import { default as RedisClient } from 'ioredis';
import RedisStore from 'connect-redis';

// app module

import { AppModule, mongoClose } from './../../src/app.module';

// configure mongoose error filters

import { MongooseValidationErrorFilter } from '../../src/database/mongoose-error';
import { MongooseCastErrorFilter } from '../../src/database/mongoose-error';
import { MongoErrorFilter } from '../../src/database/mongoose-error';

// schemas

// import { AgentEntity } from '../../src/v1/agent/entities/agent.entity';
// import { ConversationEntity } from '../../src/v1/conversation/entities/conversation.entity';
// import { ConversationMessageEntity } from '../../src/v1/conversation-message/entities/conversation-message.entity';
import { SessionEntity } from '../../src/v1/session/entities/session.entity';
import { UserEntity } from '../../src/v1/user/entities/user.entity';
// import { UserIntegrationGmailEntity } from '../../src/v1/user-integration-gmail/entities/user-integration-gmail.entity';
// import { UserIntegrationGoogleCalendarEntity } from '../../src/v1/user-integration-google-calendar/entities/user-integration-google-calendar.entity';
// import { UserIntegrationRsyncEntity } from '../../src/v1/user-integration-rsync/entities/user-integration-rsync.entity';
// import { UserIntegrationSFTPEntity } from '../../src/v1/user-integration-sftp/entities/user-integration-sftp.entity';
// import { UserWorkspaceEntity } from '../../src/v1/user-workspace/entities/user-workspace.entity';
import { WorkspaceEntity } from '../../src/v1/workspace/entities/workspace.entity';

// variables

let _app: INestApplication;

const MODELS: any = {};

let _redisClient: RedisClient;

export class App {
  static async init() {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const app = moduleFixture.createNestApplication();

    const redis = new RedisClient({
      host: process.env.REDIS_URL,
      port: parseInt(process.env.REDIS_PORT),
      db: parseInt(process.env.REDIS_DB),
    });

    // tests don't need to persist data between tests
    // so we can use the in memory store
    // we don't want to use a Redis store because that is not what our tests are testing for
    app.use(
      expressSession({
        secret: 'secret',
        resave: false,
        saveUninitialized: false,
      }),
    );

    app.enableVersioning({
      type: VersioningType.URI,
    });

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );

    app.useGlobalFilters(new MongooseValidationErrorFilter());
    app.useGlobalFilters(new MongooseCastErrorFilter());
    app.useGlobalFilters(new MongoErrorFilter());

    await app.init();

    // TODO: load all the models
    // load app the models so we can use them in tests

    // MODELS.agent = app.get<Model<AgentEntity>>(getModelToken(AgentEntity.name));

    // MODELS.conversation = app.get<Model<ConversationEntity>>(
    //   getModelToken(ConversationEntity.name),
    // );

    // MODELS.conversationMessage = app.get<Model<ConversationMessageEntity>>(
    //   getModelToken(ConversationMessageEntity.name),
    // );

    MODELS.session = app.get<Model<SessionEntity>>(
      getModelToken(SessionEntity.name),
    );

    MODELS.user = app.get<Model<UserEntity>>(getModelToken(UserEntity.name));

    // MODELS.userIntegrationGmail = app.get<Model<UserIntegrationGmailEntity>>(
    //   getModelToken(UserIntegrationGmailEntity.name),
    // );
    // MODELS.userIntegrationGoogleCalendar = app.get<
    //   Model<UserIntegrationGoogleCalendarEntity>
    // >(getModelToken(UserIntegrationGoogleCalendarEntity.name));

    // MODELS.userIntegrationRsync = app.get<Model<UserIntegrationRsyncEntity>>(
    //   getModelToken(UserIntegrationRsyncEntity.name),
    // );

    // MODELS.userIntegrationSFTP = app.get<Model<UserIntegrationSFTPEntity>>(
    //   getModelToken(UserIntegrationSFTPEntity.name),
    // );

    // MODELS.userWorkspace = app.get<Model<UserWorkspaceEntity>>(
    //   getModelToken(UserWorkspaceEntity.name),
    // );

    MODELS.workspace = app.get<Model<WorkspaceEntity>>(
      getModelToken(WorkspaceEntity.name),
    );

    // this is a workaround for a bug in mongodb-memory-server
    // https://github.com/nodkz/mongodb-memory-server/issues/102
    // https://github.com/nodkz/mongodb-memory-server/issues/102#issuecomment-464667997

    // this needs to be combined with creating indexes outside of @Prop
    await MODELS.user.ensureIndexes();

    _app = app;

    _redisClient = redis;

    return {
      app: _app,
      MODELS: MODELS,
    };
  }

  static async close() {
    mongoClose();

    if (_app) {
      try {
        _app.close();
      } catch (e) {
        console.log(e);
      }
    }

    if (_redisClient) {
      try {
        _redisClient.quit();
      } catch (e) {
        console.log(e);
      }
    }

    return _app;
  }
}
