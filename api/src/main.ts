// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

import { NestFactory } from '@nestjs/core';

import {
  ArgumentsHost,
  Catch,
  BadRequestException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';

import { NestExpressApplication } from '@nestjs/platform-express';

import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

// configure mongoose error filters

import { MongooseValidationErrorFilter } from './database/mongoose-error';
import { MongooseCastErrorFilter } from './database/mongoose-error';
import { MongoErrorFilter } from './database/mongoose-error';

// modules

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.disable('x-powered-by');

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

  const config = new DocumentBuilder()
    .setTitle('Docs')
    .setDescription('The API documentation.')
    .setVersion('1.0')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('swagger', app, document);

  await app.listen(process.env.HTTP_PORT || 8443);
}

bootstrap();
