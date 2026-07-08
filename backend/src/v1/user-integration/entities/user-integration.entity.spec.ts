import { uuidv7 } from 'uuidv7';

import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

import {
  UserIntegrationEntity,
  UserIntegrationStatus,
} from './user-integration.entity';
import { UserEntity } from '../../user/entities/user.entity';

describe('UserIntegrationEntity (Postgres Integration)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          host: process.env.POSTGRES_URL,
          port: parseInt(process.env.POSTGRES_PORT),
          username: process.env.POSTGRES_USERNAME,
          password: process.env.POSTGRES_PASSWORD,
          database: process.env.POSTGRES_DB,
          entities: [UserIntegrationEntity, UserEntity],
          synchronize: true,
          // delete the table/schema before each test
          dropSchema: true,
          logging: false,
          namingStrategy: new SnakeNamingStrategy(),
        }),
        TypeOrmModule.forFeature([UserIntegrationEntity, UserEntity]),
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);
  });

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('should create, save, and retrieve a user integration correctly', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.integrationId = 'slack';
    userIntegration.integrationDomain = 'integrations/slack';
    userIntegration.credentials = {
      accessToken: 'xoxb-test-token',
      refreshToken: 'refresh-test-token',
    };
    userIntegration.config = {
      channel: '#engineering',
      pollInterval: 300,
    };
    userIntegration.meta = {
      expiresAt: '2025-10-11T10:00:00Z',
    };
    userIntegration.status = UserIntegrationStatus.ACTIVE;

    await userIntegrationRepo.save(userIntegration);

    const savedUserIntegration = await userIntegrationRepo.findOne({
      where: { id: userIntegration.id },
    });

    expect(savedUserIntegration).toBeDefined();
    expect(savedUserIntegration.id).toBeDefined();
    expect(savedUserIntegration.userId).toBe(user.id);
    expect(savedUserIntegration.integrationId).toBe('slack');
    expect(savedUserIntegration.integrationDomain).toBe('integrations/slack');
    expect(savedUserIntegration.credentials).toEqual({
      accessToken: 'xoxb-test-token',
      refreshToken: 'refresh-test-token',
    });
    expect(savedUserIntegration.config).toEqual({
      channel: '#engineering',
      pollInterval: 300,
    });
    expect(savedUserIntegration.meta).toEqual({
      expiresAt: '2025-10-11T10:00:00Z',
    });
    expect(savedUserIntegration.status).toBe(UserIntegrationStatus.ACTIVE);
    expect(savedUserIntegration.createdAt).toBeInstanceOf(Date);
    expect(savedUserIntegration.updatedAt).toBeInstanceOf(Date);
    expect(savedUserIntegration.deletedAt).toBeNull();
  });

  it('should exclude credentials in toJSON()', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.integrationId = 'notion';
    userIntegration.integrationDomain = 'integrations/notion';
    userIntegration.credentials = {
      apiKey: 'secret-api-key',
    };
    userIntegration.config = {};
    userIntegration.meta = {};

    await userIntegrationRepo.save(userIntegration);

    const plain = userIntegration.toJSON();

    expect(plain).toHaveProperty('id');
    expect(plain).toHaveProperty('userId');
    expect(plain).toHaveProperty('integrationId');
    expect(plain).toHaveProperty('integrationDomain');
    expect(plain).toHaveProperty('config');
    expect(plain).toHaveProperty('meta');
    expect(plain).toHaveProperty('status');
    expect(plain).toHaveProperty('createdAt');
    expect(plain).toHaveProperty('updatedAt');
    expect(plain).toHaveProperty('deletedAt');
    // expect the JSON object to have credentials property with redacted value
    expect(plain).toHaveProperty('credentials');
    expect(plain.credentials).toBe('***REDACTED***');
  });

  it('should allow multiple integrations of the same domain for one user', async () => {
    // Deliberately no uniqueness constraint on (userId, integrationId) - a
    // user can have several integrations of the same domain (e.g. multiple
    // crawlers pointed at different sites). See the comment on this
    // entity's @Index decorators. (userId, id) is a separate unique index
    // that exists only to back a composite FK from
    // user_integration_content, not to enforce per-domain uniqueness.
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);

    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    const userIntegration1 = new UserIntegrationEntity();
    userIntegration1.userId = user.id;
    userIntegration1.integrationId = 'gmail';
    userIntegration1.integrationDomain = 'integrations/gmail';
    userIntegration1.credentials = { token: 'test1' };
    userIntegration1.config = {};
    userIntegration1.meta = {};

    await userIntegrationRepo.save(userIntegration1);

    const userIntegration2 = new UserIntegrationEntity();
    userIntegration2.userId = user.id;
    userIntegration2.integrationId = 'gmail';
    userIntegration2.integrationDomain = 'integrations/gmail';
    userIntegration2.credentials = { token: 'test2' };
    userIntegration2.config = {};
    userIntegration2.meta = {};

    const saved = await userIntegrationRepo.save(userIntegration2);
    expect(saved.id).not.toBe(userIntegration1.id);
  });
});
