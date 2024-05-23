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
  public app: INestApplication;

  static async init() {
    let app: INestApplication;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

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
