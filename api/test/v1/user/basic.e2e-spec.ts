import * as dotenv from 'dotenv';

dotenv.config();

import { INestApplication } from '@nestjs/common';

import {
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';

import { MongooseModule, getModelToken } from '@nestjs/mongoose';

import { Test, TestingModule } from '@nestjs/testing';

import { Model } from 'mongoose';

let MONGODB_CONNECTION_URL;

if (!process.env.MONGO_USERNAME && !process.env.MONGO_PASSWORD) {
  MONGODB_CONNECTION_URL = `mongodb://${process.env.MONGO_URL}:${process.env.MONGO_PORT}`;
} else {
  MONGODB_CONNECTION_URL = `mongodb://${process.env.MONGO_USERNAME}:${process.env.MONGO_PASSWORD}@${process.env.MONGO_URL}:${process.env.MONGO_PORT}/${process.env.MONGO_DATABASE}`;
}

import { AppModule } from '../../../src/app.module';

import { UserModule } from '../../../src/v1/user/user.module';
import { UserEntity } from '../../../src/v1/user/entities/user.entity';

describe('UserController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(MONGODB_CONNECTION_URL),
        // AppModule,
        UserModule
      ],
    }).compile();

    const app = moduleFixture.createNestApplication();

    app.enableVersioning({
      type: VersioningType.URI,
    });

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );

    await app.init();

    const userModel = app.get<Model<UserEntity>>(getModelToken(UserEntity.name));

    userModel.create({
      name: 'test',
      email: '     tes  t@  t e   st  .t  e s t',
      password: 'password',
    });

    // const userModel = app.get<Model<UserEntity>>(UserEntity.name);

    console.log(userModel);
  });

  afterAll(async () => {
  });

  describe('POST /v1/user', () => {

    it('(POST) /v1/user', async () => {
    });
  });
});
