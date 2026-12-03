import { uuidv7 } from 'uuidv7';

import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from '../../../common/database/snake-naming.strategy';
import { createEntityTestSchema } from '../../../common/database/entity-test-schema';

import { UserSessionEntity } from './user-session.entity';
import { UserEntity } from '../../user/entities/user.entity';

describe('UserSessionEntity (Postgres Integration)', () => {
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
          entities: [UserSessionEntity, UserEntity],
          synchronize: true,
          // never public, where migrations build the e2e tables
          schema: await createEntityTestSchema(),
          // delete the table/schema before each test
          dropSchema: true,
          logging: false,
          namingStrategy: new SnakeNamingStrategy(),
        }),
        TypeOrmModule.forFeature([UserSessionEntity, UserEntity]),
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);
  });

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('creates, saves, and retrieves a user session correctly', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const sessionRepo = dataSource.getRepository(UserSessionEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user session
    const session = new UserSessionEntity();
    session.sessionId = uuidv7();
    session.userId = user.id;
    session.ipAddress = '192.168.1.100';
    session.userAgent =
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    session.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours from now

    await sessionRepo.save(session);

    const savedSession = await sessionRepo.findOne({
      where: { id: session.id },
    });

    expect(savedSession).toBeDefined();
    expect(savedSession.id).toBeDefined();
    expect(savedSession.sessionId).toBe(session.sessionId);
    expect(savedSession.userId).toBe(user.id);
    expect(savedSession.ipAddress).toBe('192.168.1.100');
    expect(savedSession.userAgent).toContain('Chrome/120.0.0.0');
    expect(savedSession.expiresAt).toBeInstanceOf(Date);
    expect(savedSession.createdAt).toBeInstanceOf(Date);
    expect(savedSession.updatedAt).toBeInstanceOf(Date);
  });

  it('enforces unique constraint on sessionId', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const sessionRepo = dataSource.getRepository(UserSessionEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    const sessionId = uuidv7();

    // Create first session
    const session1 = new UserSessionEntity();
    session1.sessionId = sessionId;
    session1.userId = user.id;
    session1.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await sessionRepo.save(session1);

    // Try to create duplicate session with same sessionId
    const session2 = new UserSessionEntity();
    session2.sessionId = sessionId; // Same sessionId
    session2.userId = user.id;
    session2.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await expect(sessionRepo.save(session2)).rejects.toThrow();
  });

  it('allows nullable ipAddress and userAgent', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const sessionRepo = dataSource.getRepository(UserSessionEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create session without ipAddress and userAgent
    const session = new UserSessionEntity();
    session.sessionId = uuidv7();
    session.userId = user.id;
    session.ipAddress = null;
    session.userAgent = null;
    session.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await sessionRepo.save(session);

    const savedSession = await sessionRepo.findOne({
      where: { id: session.id },
    });

    expect(savedSession).toBeDefined();
    expect(savedSession.ipAddress).toBeNull();
    expect(savedSession.userAgent).toBeNull();
  });

  it('creates multiple sessions for the same user', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const sessionRepo = dataSource.getRepository(UserSessionEntity);

    // Create a test user first
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@yewsearch.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create first session
    const session1 = new UserSessionEntity();
    session1.sessionId = uuidv7();
    session1.userId = user.id;
    session1.ipAddress = '192.168.1.100';
    session1.userAgent = 'Chrome';
    session1.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await sessionRepo.save(session1);

    // Create second session for same user
    const session2 = new UserSessionEntity();
    session2.sessionId = uuidv7(); // Different sessionId
    session2.userId = user.id; // Same userId
    session2.ipAddress = '192.168.1.101';
    session2.userAgent = 'Firefox';
    session2.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await sessionRepo.save(session2);

    const sessions = await sessionRepo.find({
      where: { userId: user.id },
    });

    expect(sessions).toHaveLength(2);
    expect(sessions[0].userId).toBe(user.id);
    expect(sessions[1].userId).toBe(user.id);
    expect(sessions[0].sessionId).not.toBe(sessions[1].sessionId);
  });
});
