import * as dotenv from 'dotenv';

dotenv.config();

import { uuidv7 } from 'uuidv7';

import { Response, NextFunction } from 'express';

// session

import { default as expressSession } from 'express-session';
// import { default as RedisClient } from 'ioredis';
// import RedisStore from 'connect-redis';

// this app module should be used in every test
// this module sets up the app correctly for testing
// we don't want to replicate this app module code in every test

import { Test, TestingModule } from '@nestjs/testing';

import {
  INestApplication,
  ValidationPipe,
  VersioningType,
  LoggerService,
} from '@nestjs/common';

import { NestExpressApplication } from '@nestjs/platform-express';

import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

// app module

import { BaseRequest } from '../../src/common/dto/requests';

import { ResponseInterceptor } from '../../src/common/dto/responses';

import { AppModule } from '../../src/app.module';
import { MCP_SERVER_ENABLED } from '../../src/common/config/secrets';
import { mcpStrategy } from '../../src/mcp/mcp.strategy';

// entities

import { UserSessionEntity } from '../../src/v1/user-session/entities/user-session.entity';
import { UserEntity } from '../../src/v1/user/entities/user.entity';
import { UserIntegrationEntity } from '../../src/v1/user-integration/entities/user-integration.entity';
import { UserIntegrationContentEntity } from '../../src/v1/user-integration-content/entities/user-integration-content.entity';

// integration polling

import { PollingModule } from '../../src/integration/_polling/polling.module';

// variables

let _app: INestApplication;
let _dataSource: DataSource;

const REPOSITORIES: any = {};

class NoopLogger implements LoggerService {
  log(message: any, ...optionalParams: any[]) {}
  error(message: any, ...optionalParams: any[]) {}
  warn(message: any, ...optionalParams: any[]) {}
  debug?(message: any, ...optionalParams: any[]) {}
  verbose?(message: any, ...optionalParams: any[]) {}
}

export class App {
  static async init() {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // disable all logging in e2e tests
      .setLogger(new NoopLogger())
      // override the PollingModule so that cron jobs don't activate during testing
      .overrideProvider(PollingModule)
      .useValue({
        checkForDuePolls: jest.fn(),
      })
      .compile();

    const app = moduleFixture.createNestApplication<NestExpressApplication>();

    // Mirrors main.ts - see the comment there. Needed here too since the
    // test harness builds its own Express instance via
    // createNestApplication(), separate from main.ts's bootstrap.
    app.set('query parser', 'extended');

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

    // attach a requestId and start for logging each request
    // these are used by the ResponseInterceptor to add more data
    // using app.use because it run the earliest in the lifecycle
    app.use((req: BaseRequest, res: Response, next: NextFunction) => {
      req.requestId = uuidv7();
      req.start = new Date();
      next();
    });

    app.useGlobalInterceptors(
      new ResponseInterceptor(), // Add response metadata
    );

    // app.use(
    //   expressSession({
    //     secret: process.env.SESSION_SECRET || 'change-this-in-production',
    //     resave: false,
    //     saveUninitialized: false,
    //     cookie: {
    //       httpOnly: true,
    //       secure: process.env.NODE_ENV === 'production',
    //       sameSite: 'strict',
    //       maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    //       domain: process.env.SESSION_DOMAIN || undefined,
    //     },
    //     store: new RedisStore({
    //       client: redisClient,
    //       prefix: 'sess:',
    //     }),
    //   }),
    // );

    // Mirrors main.ts's bootstrap: the MCP transport's request handlers
    // aren't wired up until the microservice strategy is connected and
    // started, regardless of whether app.listen() is ever called. Gated
    // the same way as production - a no-op for every existing test since
    // MCP_SERVER_ENABLED defaults to false.
    if (MCP_SERVER_ENABLED) {
      mcpStrategy.setHttpAdapter(app.getHttpAdapter());
      app.connectMicroservice({ strategy: mcpStrategy });
    }

    await app.init();

    if (MCP_SERVER_ENABLED) {
      await app.startAllMicroservices();
    }

    // Load TypeORM repositories for use in tests
    REPOSITORIES.user = app.get<Repository<UserEntity>>(
      getRepositoryToken(UserEntity),
    );
    REPOSITORIES.userSession = app.get<Repository<UserSessionEntity>>(
      getRepositoryToken(UserSessionEntity),
    );
    REPOSITORIES.userIntegration = app.get<Repository<UserIntegrationEntity>>(
      getRepositoryToken(UserIntegrationEntity),
    );
    REPOSITORIES.userIntegrationContent = app.get<
      Repository<UserIntegrationContentEntity>
    >(getRepositoryToken(UserIntegrationContentEntity));

    // Get DataSource for database operations like clearing tables
    _dataSource = app.get(DataSource);

    _app = app;

    return {
      app: _app,
      REPOSITORIES: REPOSITORIES,
      dataSource: _dataSource,
    };
  }

  static async close() {
    if (_app) {
      try {
        await _app.close();
      } catch (e) {
        console.log(e);
      }
    }

    return _app;
  }

  /**
   * Clear all data from the database
   * Useful for resetting state between tests
   */
  static async clearDatabase() {
    if (!_dataSource) {
      return;
    }

    const entities = _dataSource.entityMetadatas;

    const truncatePromises = entities.map((entity) => {
      const repository = _dataSource.getRepository(entity.name);
      return repository.query(
        `TRUNCATE TABLE "${entity.tableName}" RESTART IDENTITY CASCADE;`,
      );
    });

    await Promise.all(truncatePromises);
  }
}
