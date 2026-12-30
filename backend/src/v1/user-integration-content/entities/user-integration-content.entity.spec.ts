import { uuidv7 } from 'uuidv7';

import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, QueryFailedError } from 'typeorm';
import { SnakeNamingStrategy } from '../../../common/database/snake-naming.strategy';
import {
  ENTITY_TEST_SCHEMA,
  createEntityTestSchema,
} from '../../../common/database/entity-test-schema';

import { UserEntity } from '../../user/entities/user.entity';

import { UserIntegrationEntity } from '../../user-integration/entities/user-integration.entity';

import { UserIntegrationContentEntity } from './user-integration-content.entity';

describe('UserIntegrationContentEntity (Postgres Integration)', () => {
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
          entities: [
            UserIntegrationContentEntity,
            UserIntegrationEntity,
            UserEntity,
          ],
          synchronize: true,
          // never public, where migrations build the e2e tables
          schema: await createEntityTestSchema(),
          // delete the table/schema before each test
          dropSchema: true,
          logging: false,
          namingStrategy: new SnakeNamingStrategy(),
        }),
        TypeOrmModule.forFeature([
          UserIntegrationContentEntity,
          UserIntegrationEntity,
          UserEntity,
        ]),
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);

    // The (user_id, user_integration_id) -> user_integration(user_id, id)
    // composite FK that enforces content ownership is created via raw SQL
    // in migrations/1769952000000-enforce-user-integration-content-ownership.ts,
    // not via TypeORM entity decorators - `synchronize: true` above has no
    // way to generate it from the entity classes alone. Apply the same SQL
    // here so this test exercises the real production constraint instead of
    // silently testing nothing. See docs/docs/testing/README.md.
    await dataSource.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_integration_user_id_id"
      ON "${ENTITY_TEST_SCHEMA}"."user_integration" ("user_id", "id");
    `);
    await dataSource.query(`
      ALTER TABLE "${ENTITY_TEST_SCHEMA}"."user_integration_content"
      ADD CONSTRAINT "FK_user_integration_content_user_id_user_integration_id"
      FOREIGN KEY ("user_id", "user_integration_id")
      REFERENCES "${ENTITY_TEST_SCHEMA}"."user_integration" ("user_id", "id")
      ON DELETE NO ACTION
      ON UPDATE NO ACTION;
    `);
  });

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('creates, saves, and retrieves a Gmail email content correctly', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);
    const contentRepo = dataSource.getRepository(UserIntegrationContentEntity);

    // Create test user
    const user = new UserEntity();
    user.name = 'Test User';
    user.email = `${uuidv7()}@canknowpy.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration (Gmail)
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration.integrationDomain = 'gmail';
    userIntegration.credentials = { accessToken: 'test-token' };
    userIntegration.config = {};
    await userIntegrationRepo.save(userIntegration);

    // Create Gmail email content
    const content = new UserIntegrationContentEntity();
    content.userId = user.id;
    content.userIntegrationId = userIntegration.id;
    content.integrationDomain = 'gmail';
    content.content = {
      from: 'sender@example.com',
      to: 'user@example.com',
      subject: 'Test Email',
      bodyText: 'This is a test email',
      bodyHtml: '<p>This is a test email</p>',
      messageId: '<msg123@gmail.com>',
      threadId: 'thread_456',
      labels: ['INBOX', 'IMPORTANT'],
      hasAttachments: false,
    };
    content.contentSize = 1024;
    content.externalId = '18a4b5c6d7e8f9';
    content.externalTimestamp = new Date('2025-10-10T09:30:00Z');

    await contentRepo.save(content);

    const savedContent = await contentRepo.findOne({
      where: { id: content.id },
    });

    expect(savedContent).toBeDefined();
    expect(savedContent.id).toBeDefined();
    expect(savedContent.userId).toBe(user.id);
    expect(savedContent.userIntegrationId).toBe(userIntegration.id);
    expect(savedContent.integrationDomain).toBe('gmail');
    expect(savedContent.content).toEqual({
      from: 'sender@example.com',
      to: 'user@example.com',
      subject: 'Test Email',
      bodyText: 'This is a test email',
      bodyHtml: '<p>This is a test email</p>',
      messageId: '<msg123@gmail.com>',
      threadId: 'thread_456',
      labels: ['INBOX', 'IMPORTANT'],
      hasAttachments: false,
    });
    expect(savedContent.contentSize).toBe(1024);
    expect(savedContent.externalId).toBe('18a4b5c6d7e8f9');
    expect(savedContent.externalTimestamp).toEqual(
      new Date('2025-10-10T09:30:00Z'),
    );
    expect(savedContent.createdAt).toBeInstanceOf(Date);
    expect(savedContent.updatedAt).toBeInstanceOf(Date);
    expect(savedContent.deletedAt).toBeNull();
  });

  it('creates, saves, and retrieves a Slack message content correctly', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);
    const contentRepo = dataSource.getRepository(UserIntegrationContentEntity);

    // Create test user
    const user = new UserEntity();
    user.name = 'Test User 2';
    user.email = `${uuidv7()}@canknowpy.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration (Slack)
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration.integrationDomain = 'slack';
    userIntegration.credentials = { accessToken: 'xoxb-test-token' };
    userIntegration.config = { channel: '#engineering' };
    await userIntegrationRepo.save(userIntegration);

    // Create Slack message content
    const content = new UserIntegrationContentEntity();
    content.userId = user.id;
    content.userIntegrationId = userIntegration.id;
    content.integrationDomain = 'slack';
    content.content = {
      channelId: 'C123456',
      channelName: 'engineering',
      sender: 'john.doe',
      senderName: 'John Doe',
      message: 'Hey team, the deployment is complete!',
      mentions: ['@jane', '@bob'],
      reactions: [
        { emoji: 'thumbsup', count: 5 },
        { emoji: 'rocket', count: 3 },
      ],
      threadTs: null,
      messageType: 'message',
      isThread: false,
      replyCount: 0,
    };
    content.contentSize = 487;
    content.externalId = '1234567890.123456';
    content.externalTimestamp = new Date('2025-10-10T14:30:00Z');

    await contentRepo.save(content);

    const savedContent = await contentRepo.findOne({
      where: { id: content.id },
    });

    expect(savedContent).toBeDefined();
    expect(savedContent.integrationDomain).toBe('slack');
    expect(savedContent.content.channelName).toBe('engineering');
    expect(savedContent.content.sender).toBe('john.doe');
    expect(savedContent.contentSize).toBe(487);
  });

  it('creates, saves, and retrieves FTP file content correctly', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);
    const contentRepo = dataSource.getRepository(UserIntegrationContentEntity);

    // Create test user
    const user = new UserEntity();
    user.name = 'Test User 3';
    user.email = `${uuidv7()}@canknowpy.com`;
    user.password = 'password123';
    await userRepo.save(user);

    // Create user integration (FTP)
    const userIntegration = new UserIntegrationEntity();
    userIntegration.userId = user.id;
    userIntegration.organizationId = '00000000-0000-4000-8000-000000000001';
    userIntegration.integrationDomain = 'ftp';
    userIntegration.credentials = {
      host: 'ftp.example.com',
      username: 'testuser',
      password: 'testpass',
    };
    userIntegration.config = { path: '/uploads' };
    await userIntegrationRepo.save(userIntegration);

    // Create FTP file content
    const content = new UserIntegrationContentEntity();
    content.userId = user.id;
    content.userIntegrationId = userIntegration.id;
    content.integrationDomain = 'ftp';
    content.content = {
      filename: 'invoice_2025_10.csv',
      filepath: '/uploads/invoices/invoice_2025_10.csv',
      mimeType: 'text/csv',
      rows: 1523,
      preview: 'invoice_id,customer,amount,date\n12345,Acme Corp,1500.00,...',
      size: 45632,
      lastModified: '2025-10-09T23:45:00Z',
      permissions: 'rw-r--r--',
      encoding: 'utf-8',
    };
    content.contentSize = 45632;
    content.externalId = '/uploads/invoices/invoice_2025_10.csv';
    content.externalTimestamp = new Date('2025-10-09T23:45:00Z');

    await contentRepo.save(content);

    const savedContent = await contentRepo.findOne({
      where: { id: content.id },
    });

    expect(savedContent).toBeDefined();
    expect(savedContent.integrationDomain).toBe('ftp');
    expect(savedContent.content.filename).toBe('invoice_2025_10.csv');
    expect(savedContent.contentSize).toBe(45632);
  });

  it('rejects content when userId does not match userIntegration owner', async () => {
    const userRepo = dataSource.getRepository(UserEntity);
    const userIntegrationRepo = dataSource.getRepository(UserIntegrationEntity);
    const contentRepo = dataSource.getRepository(UserIntegrationContentEntity);

    const user1 = await userRepo.save(
      userRepo.create({
        name: 'Owner User',
        email: `${uuidv7()}@canknowpy.com`,
        password: 'password123',
      }),
    );

    const user2 = await userRepo.save(
      userRepo.create({
        name: 'Different User',
        email: `${uuidv7()}@canknowpy.com`,
        password: 'password123',
      }),
    );

    const userIntegration = await userIntegrationRepo.save(
      userIntegrationRepo.create({
        organizationId: '00000000-0000-4000-8000-000000000001',
        userId: user1.id,
        integrationDomain: 'hello-world',
        credentials: {},
        config: {},
      }),
    );

    const content = contentRepo.create({
      userId: user2.id,
      userIntegrationId: userIntegration.id,
      integrationDomain: 'hello-world',
      content: {},
      contentSize: 1,
      externalId: 'abcd',
      externalTimestamp: new Date(),
    });

    await expect(contentRepo.save(content)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
  });
});
