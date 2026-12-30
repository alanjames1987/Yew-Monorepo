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

// Tests insert accounts straight through these repositories, skipping
// UserService.createOne, which puts a new account in the default
// organization (Trello yZHpHevi). Do the same here so test data looks like
// real data, and give them `*` there. Only these test-facing wrappers
// change; the app's repositories don't.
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
      dataSource.transaction(async (manager) => {
        await organizationService.addUserToDefault(user.id, manager);
        // Every test user may do everything, like the accounts the
        // organization grants migration gave `*`: they hold `*` in the
        // default organization. Tests about missing permissions use
        // asMember or onlyPermissions.
        await manager.query(
          `INSERT INTO organization_grant (organization_id, user_id, permission)
           SELECT organization.id, $1, '*'
           FROM organization
           WHERE organization.is_default
             AND organization.owner_user_id <> $1`,
          [user.id],
        );
      }),
  );

  // Every integration belongs to one organization (Trello ejNdM3Ei). One
  // saved here without one goes in the organization its owner joined first,
  // the same rule the migration used for existing rows.
  REPOSITORIES.userIntegration = wrap(
    REPOSITORIES.userIntegration,
    async (integration) => {
      if (integration.organizationId || !integration.userId) {
        return;
      }
      integration.organizationId = await firstOrganizationOf(
        dataSource,
        integration.userId,
      );
    },
  );
}

/** The organization someone joined first, as the migration chose it. */
export async function firstOrganizationOf(
  dataSource: DataSource,
  userId: string,
): Promise<string> {
  const [row] = await dataSource.query(
    `SELECT organization_user.organization_id AS id
     FROM organization_user
     JOIN organization ON organization.id = organization_user.organization_id
     WHERE organization_user.user_id = $1
     ORDER BY organization_user.created_at, organization.is_default DESC,
       organization.created_at, organization.id
     LIMIT 1`,
    [userId],
  );
  if (row) {
    return row.id;
  }
  // Someone a test took out of every organization: their rows stay in the
  // default one, as if they had left it
  const [fallback] = await dataSource.query(
    'SELECT id FROM organization WHERE is_default',
  );
  if (!fallback) {
    throw new Error(`${userId} is in no organization, and there is no default`);
  }
  return fallback.id;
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

    // One statement for every table: truncating them in parallel deadlocks
    // on tables several others point at, like `grant`. `permission` is
    // filled by migrations, not by tests, so it's kept.
    const tables = _dataSource.entityMetadatas
      .map((entity) => entity.tableName)
      .filter((tableName) => tableName !== 'permission')
      .map((tableName) => `"${tableName}"`)
      .join(', ');

    await _dataSource.query(
      `TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE;`,
    );
  }
}
