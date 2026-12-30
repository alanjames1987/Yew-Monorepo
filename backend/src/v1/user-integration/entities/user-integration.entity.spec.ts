import { uuidv7 } from 'uuidv7';

import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from '../../../common/database/snake-naming.strategy';
import { createEntityTestSchema } from '../../../common/database/entity-test-schema';

import { UserIntegrationEntity } from './user-integration.entity';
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
          // never public, where migrations build the e2e tables
          schema: await createEntityTestSchema(),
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

  it('creates, saves, and retrieves a user integration correctly', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@canknowpy.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration.integrationDomain = 'slack';
    userIntegration.credentials = {
      accessToken: 'xoxb-test-token',
      refreshToken: 'refresh-test-token',
    };
    userIntegration.config = {
      channel: '#engineering',
      pollInterval: 300,
    };

    await userIntegrationRepo.save(userIntegration);

    const savedUserIntegration = await userIntegrationRepo.findOne({
      where: { id: userIntegration.id },
    });

    expect(savedUserIntegration).toBeDefined();
    expect(savedUserIntegration.id).toBeDefined();
    expect(savedUserIntegration.userId).toBe(user.id);
    expect(savedUserIntegration.integrationDomain).toBe('slack');
    expect(savedUserIntegration.credentials).toEqual({
      accessToken: 'xoxb-test-token',
      refreshToken: 'refresh-test-token',
    });
    expect(savedUserIntegration.config).toEqual({
      channel: '#engineering',
      pollInterval: 300,
    });
    expect(savedUserIntegration.createdAt).toBeInstanceOf(Date);
    expect(savedUserIntegration.updatedAt).toBeInstanceOf(Date);
    expect(savedUserIntegration.deletedAt).toBeNull();
  });

  it('excludes credentials in toJSON()', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@canknowpy.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration.integrationDomain = 'notion';
    userIntegration.credentials = {
      apiKey: 'secret-api-key',
    };
    userIntegration.config = {};

    await userIntegrationRepo.save(userIntegration);

    const plain = userIntegration.toJSON();

    expect(plain).toHaveProperty('id');
    expect(plain).toHaveProperty('userId');
    expect(plain).toHaveProperty('integrationDomain');
    expect(plain).toHaveProperty('config');
    expect(plain).toHaveProperty('createdAt');
    expect(plain).toHaveProperty('updatedAt');
    expect(plain).toHaveProperty('deletedAt');
    // expect the JSON object to have credentials property with redacted value
    expect(plain).toHaveProperty('credentials');
    expect(plain.credentials).toBe('***REDACTED***');
  });

  it('allows multiple integrations of the same domain for one user', async () => {
    // Deliberately no uniqueness constraint on (userId, integrationDomain) - a
    // user can have several integrations of the same domain (e.g. multiple
    // crawlers pointed at different sites). See the comment on this
    // entity's @Index decorators. (userId, id) is a separate unique index
    // that exists only to back a composite FK from
    // user_integration_content, not to enforce per-domain uniqueness.
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);

    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@canknowpy.com`;
    user.password = 'password123';
    await userRepo.save(user);

    const userIntegration1 = new UserIntegrationEntity();
    userIntegration1.userId = user.id;
    userIntegration1.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration1.integrationDomain = 'gmail';
    userIntegration1.credentials = { token: 'test1' };
    userIntegration1.config = {};

    await userIntegrationRepo.save(userIntegration1);

    const userIntegration2 = new UserIntegrationEntity();
    userIntegration2.userId = user.id;
    userIntegration2.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration2.integrationDomain = 'gmail';
    userIntegration2.credentials = { token: 'test2' };
    userIntegration2.config = {};

    const saved = await userIntegrationRepo.save(userIntegration2);
    expect(saved.id).not.toBe(userIntegration1.id);
  });
});
