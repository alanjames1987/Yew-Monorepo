// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

import { NestFactory } from '@nestjs/core';

import {
  // ArgumentsHost,
  // Catch,
  // BadRequestException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';

import { NestExpressApplication } from '@nestjs/platform-express';

import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

// import { Error as MongooseError } from 'mongoose';
// import { MongoError } from 'mongodb';

// modules

import { AppModule } from './app.module';

// configure mongoose

// @Catch(MongooseError.ValidationError)
// class MongooseValidationErrorFilter {
//   catch(exception: MongooseError.ValidationError, host: ArgumentsHost): any {
//     const ctx = host.switchToHttp();
//     const response = ctx.getResponse();
//     const err = new BadRequestException();
//     err.message = exception.message;
//     return response.status(400).json(err);
//   }
// }

// @Catch(MongooseError.CastError)
// class MongooseCastErrorFilter {
//   catch(exception: MongooseError.CastError, host: ArgumentsHost): any {
//     const ctx = host.switchToHttp();
//     const response = ctx.getResponse();
//     const err = new BadRequestException();
//     err.message = `cast error: ${exception.value} to ${exception.kind} at ${exception.path} property`;
//     return response.status(400).json(err);
//   }
// }

// @Catch(MongoError)
// class MongoErrorFilter {
//   catch(exception: MongoError, host: ArgumentsHost): any {
//     const ctx = host.switchToHttp();
//     const response = ctx.getResponse();
//     const err = new BadRequestException();
//     if (exception.code === 11000) {
//       err.message = `duplicate key: ${exception.message}`;
//       return response.status(409).json(err);
//     }
//     err.message = `mongo error: ${exception.message}`;
//     return response.status(400).json(err);
//   }
// }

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

  // app.useGlobalFilters(new MongooseValidationErrorFilter());
  // app.useGlobalFilters(new MongooseCastErrorFilter());
  // app.useGlobalFilters(new MongoErrorFilter());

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
