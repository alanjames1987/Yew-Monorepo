import { uuidv7 } from 'uuidv7';

import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.test' });

import { UserEntity } from './user.entity';

describe('UserEntity (Postgres Integration)', () => {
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
          entities: [UserEntity],
          synchronize: true,
          // delete the table/schema before each test
          // dropSchema: true,
          logging: false,
          namingStrategy: new SnakeNamingStrategy(),
        }),
        TypeOrmModule.forFeature([UserEntity]),
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);
  });

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('should create, save, and retrieve a user correctly', async () => {
    const repo = dataSource.getRepository(UserEntity);

    const passwordRaw = 'mySuperSecretPassword123';

    const user = new UserEntity();
    user.name = 'Test User';
    // this intentionally has a space at the beginning and end to test the trim function
    user.email = ` ${uuidv7()}@yewsearch.com `;
    user.password = passwordRaw;

    await repo.save(user);

    const savedUser = await repo.findOne({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        password: true,
        created_at: true,
        updated_at: true,
        deleted_at: true,
      },
    });

    expect(savedUser).toBeDefined();
    expect(savedUser.id).toBeDefined();
    expect(savedUser.name).toBe(user.name);
    expect(savedUser.email).toBe(user.email.trim());
    expect(savedUser.password).toMatch(/^\$argon2/);
    expect(savedUser.created_at).toBeInstanceOf(Date);
    expect(savedUser.deleted_at).toBeNull();

    const isValidPassword = await savedUser.verifyPassword(passwordRaw);
    expect(isValidPassword).toBe(true);
  });

  it('should exclude password in toJSON()', async () => {
    const repo = dataSource.getRepository(UserEntity);

    const user = new UserEntity();
    user.name = 'Test User';
    user.email = ` ${uuidv7()}@yewsearch.com `;
    user.password = 'mySuperSecretPassword123';

    await repo.save(user);

    const plain = user.toJSON();

    expect(plain).toHaveProperty('id');
    expect(plain).toHaveProperty('email');
    // expect the JSON object to not have the password
    expect(plain).not.toHaveProperty('password');
    expect(plain).toHaveProperty('created_at');
    expect(plain).toHaveProperty('updated_at');
    expect(plain).toHaveProperty('deleted_at');
  });
});
