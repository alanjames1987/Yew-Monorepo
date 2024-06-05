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

// app module

import { AppModule, mongoClose } from './../../src/app.module';

let _app: INestApplication;

let MODELS: any = {};

// configure mongoose error filters

import { MongooseValidationErrorFilter } from '../../src/database/mongoose-error';
import { MongooseCastErrorFilter } from '../../src/database/mongoose-error';
import { MongoErrorFilter } from '../../src/database/mongoose-error';

// schemas

import { UserEntity } from '../../src/v1/user/entities/user.entity';

export class App {
  static async init() {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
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

    app.useGlobalFilters(new MongooseValidationErrorFilter());
    app.useGlobalFilters(new MongooseCastErrorFilter());
    app.useGlobalFilters(new MongoErrorFilter());

    await app.init();

    // TODO: load all the models
    // load app the models so we can use them in tests
    MODELS.user = app.get<Model<UserEntity>>(getModelToken(UserEntity.name));

    // this is a workaround for a bug in mongodb-memory-server
    // https://github.com/nodkz/mongodb-memory-server/issues/102
    // https://github.com/nodkz/mongodb-memory-server/issues/102#issuecomment-464667997

    // this needs to be combined with creating indexes outside of @Prop
    await MODELS.user.ensureIndexes();

    _app = app;

    return {
      app: _app,
      MODELS: MODELS,
    };
  }

  static async close() {
    mongoClose();
    _app.close();
    return _app;
  }
}
