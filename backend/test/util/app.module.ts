import * as dotenv from 'dotenv';

dotenv.config();

import { uuidv7 } from 'uuidv7';

import { Response, NextFunction } from 'express';

// session

import { default as expressSession } from 'express-session';

// this app module should be used in every test
// this module sets up the app correctly for testing
// we don't want to replicate this app module code in every test

import { Test, TestingModule } from '@nestjs/testing';
import { createValidationPipe } from '../../src/common/dto/validation-pipe';

import {
  INestApplication,
  VersioningType,
  LoggerService,
} from '@nestjs/common';

import { NestExpressApplication } from '@nestjs/platform-express';

import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

// app module

import { BaseRequest } from '../../src/common/dto/requests';

import { ResponseInterceptor } from '../../src/common/dto/responses';

import { SessionStore } from '../../src/common/session/session.store';
import { AppModule } from '../../src/app.module';
import { mcpStrategy } from '../../src/mcp/mcp.strategy';

// entities

import { UserSessionEntity } from '../../src/v1/user-session/entities/user-session.entity';
import { UserEntity } from '../../src/v1/user/entities/user.entity';
import { UserIntegrationEntity } from '../../src/v1/user-integration/entities/user-integration.entity';
import { UserIntegrationContentEntity } from '../../src/v1/user-integration-content/entities/user-integration-content.entity';
import { OrganizationService } from '../../src/v1/organization/organization.service';
import { OrganizationUserService } from '../../src/v1/organization-user/organization-user.service';

// integration polling

import { PollingModule } from '../../src/integration/_polling/polling.module';

// variables

let _app: INestApplication;
let _dataSource: DataSource;

const REPOSITORIES: any = {};

// Tests insert accounts, integrations and content straight through these
// repositories, skipping the services that handle organizations (Trello
// yZHpHevi). Do what those services do, so test data looks like real data:
// a new account joins the default organization (UserService.createOne), an
// integration goes in its owner's organization (UserIntegrationService),
// and content takes its integration's (ContentReconciliationService).
// Only these test-facing wrappers change; the app's repositories don't.
function fillOrganizationOnSave(app: NestExpressApplication) {
  const organizationService = app.get(OrganizationService);
  const organizationUserService = app.get(OrganizationUserService);
  const dataSource = app.get(DataSource);

  const wrap = (
    repository: Repository<any>,
    before: (entity: any) => Promise<void>,
    after: (entity: any) => Promise<void> = async () => {},
  ) => {
    const wrapper = Object.create(repository);
    wrapper.save = async (entityOrEntities: any, options?: any) => {
      const entities = Array.isArray(entityOrEntities)
        ? entityOrEntities
        : [entityOrEntities];
      const isNew = entities.map((entity) => !entity.id);
      for (const entity of entities) {
        await before(entity);
      }
      const saved = await repository.save(entityOrEntities, options);
      const savedList = Array.isArray(saved) ? saved : [saved];
      for (const [index, entity] of savedList.entries()) {
        if (isNew[index]) {
          await after(entity);
        }
      }
      return saved;
    };
    return wrapper;
  };

  REPOSITORIES.user = wrap(
    REPOSITORIES.user,
    async () => {},
    (user) =>
      dataSource.transaction((manager) =>
        organizationService.addUserToDefault(user.id, manager),
      ),
  );

  const userIntegrationRepository: Repository<UserIntegrationEntity> =
    REPOSITORIES.userIntegration;
  REPOSITORIES.userIntegration = wrap(
    userIntegrationRepository,
    async (entity) => {
      if (!entity.organizationId && entity.userId) {
        entity.organizationId =
          await organizationUserService.readOrganizationIdForUser(
            entity.userId,
          );
      }
    },
  );

  REPOSITORIES.userIntegrationContent = wrap(
    REPOSITORIES.userIntegrationContent,
    async (entity) => {
      if (!entity.organizationId && entity.userIntegrationId) {
        const parent = await userIntegrationRepository.findOne({
          where: { id: entity.userIntegrationId },
          withDeleted: true,
        });
        entity.organizationId = parent?.organizationId;
      }
    },
  );
}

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
    // Same as main.ts: trust one proxy hop (Traefik in prod), so req.ip is
    // the client's address from X-Forwarded-For.
    app.set('trust proxy', 1);

    // the same store main.ts uses
    app.use(
      expressSession({
        secret: 'secret',
        resave: false,
        saveUninitialized: false,
        store: app.get(SessionStore),
      }),
    );

    app.enableVersioning({
      type: VersioningType.URI,
    });

    app.useGlobalPipes(createValidationPipe());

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

    // Mirrors main.ts's bootstrap: the MCP transport's request handlers
    // aren't wired up until the microservice strategy is connected and
    // started, regardless of whether app.listen() is ever called.
    mcpStrategy.setHttpAdapter(app.getHttpAdapter());
    app.connectMicroservice({ strategy: mcpStrategy });

    await app.init();

    await app.startAllMicroservices();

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

    fillOrganizationOnSave(app);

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
