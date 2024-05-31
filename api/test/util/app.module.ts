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

// app module

import { AppModule } from './../../src/app.module';

let _app: INestApplication;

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

    await app.init();

    _app = app;

    return _app;
  }

  static async close() {
    _app.close();
    return _app;
  }
}
