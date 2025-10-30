// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

import { uuidv7 } from 'uuidv7';

import { Response, NextFunction } from 'express';

import { NestFactory } from '@nestjs/core';

import { ValidationPipe, VersioningType } from '@nestjs/common';

import { Transport } from '@nestjs/microservices';

import { NestExpressApplication } from '@nestjs/platform-express';

import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

import { BaseRequest } from './common/dto/requests';

import { ResponseInterceptor } from './common/dto/responses';

// interceptors

import { ContextInterceptor } from './common/context/context.interceptor';
import { MetricsInterceptor } from './common/metrics/metrics.interceptor';
import { TracingInterceptor } from './common/tracing/tracing.interceptor';

// configure mongoose error filters

import { MongooseValidationErrorFilter } from './database/mongoose-error';
import { MongooseCastErrorFilter } from './database/mongoose-error';
import { MongoErrorFilter } from './database/mongoose-error';

// session

import { default as expressSession } from 'express-session';
// import { default as RedisClient } from 'ioredis';
// import RedisStore from 'connect-redis';

// MongoStore
// leaving here for reference
// import { default as MongoStore } from 'connect-mongo';
// import { MONGODB_CONNECTION_URL } from './database/mongoose-connection';

// queues

// import { USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE } from './v1/user-integration-gmail/payload/get-ids.payload';
// import { USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE } from './v1/user-integration-gmail/payload/get-content.payload';

// secrets

import { RABBITMQ_CONNECTION_URL } from './common/config/secrets';

// modules

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // logger: false,
  });

  // if RABBITMQ_CONNECTION_URL is not set
  // then we are running on a cloud deploy
  // and we should not connect to RabbitMQ
  if (RABBITMQ_CONNECTION_URL) {
    // app.connectMicroservice({
    //   transport: Transport.RMQ,
    //   options: {
    //     urls: [RABBITMQ_CONNECTION_URL],
    //     queue: USER_INTEGRATION_GMAIL_CONTENT_GET_IDS_QUEUE,
    //     queueOptions: {
    //       durable: false,
    //     },
    //     // stops NestJS from automatically acking the message
    //     noAck: false,
    //     // only allow NestJS to handle X count of messages at a time
    //     // TODO: make this configurable
    //     prefetchCount: 100,
    //   },
    // });

    // app.connectMicroservice({
    //   transport: Transport.RMQ,
    //   options: {
    //     urls: [RABBITMQ_CONNECTION_URL],
    //     queue: USER_INTEGRATION_GMAIL_CONTENT_GET_CONTENT_QUEUE,
    //     queueOptions: {
    //       durable: false,
    //     },
    //     // stops NestJS from automatically acking the message
    //     noAck: false,
    //     // only allow NestJS to handle X count of messages at a time
    //     // TODO: make this configurable
    //     prefetchCount: 100,
    //   },
    // });
  }

  // const redisClient = new RedisClient({
  //   host: process.env.REDIS_URL,
  //   port: parseInt(process.env.REDIS_PORT),
  //   db: parseInt(process.env.REDIS_DB),
  //   password: process.env.REDIS_PASSWORD,
  // });

  // attach a requestId and start for logging each request
  // these are used by the ResponseInterceptor to add more data
  // using app.use because it run the earliest in the lifecycle
  app.use((req: BaseRequest, res: Response, next: NextFunction) => {
    req.requestId = uuidv7();
    req.start = new Date();
    next();
  });

  // register global interceptors
  // CRITICAL: Order matters!
  // ContextInterceptor -> TracingInterceptor -> MetricsInterceptor -> ResponseInterceptor
  app.useGlobalInterceptors(
    app.get(ContextInterceptor),       // 1. Store context in AsyncLocalStorage FIRST
    app.get(TracingInterceptor),       // 2. Extract trace context
    app.get(MetricsInterceptor),       // 3. Record metrics
    new ResponseInterceptor(),         // 4. Add response metadata
  );

  app.use(
    expressSession({
      secret: 'secret',
      resave: false,
      saveUninitialized: false,
      cookie: {
        domain: process.env.SESSION_DOMAIN || '.yewsearch.com',
      },
      // store: new RedisStore({
      //   client: redisClient,
      // }),
      // leaving here for reference
      // store: new MongoStore({
      //   mongoUrl: MONGODB_CONNECTION_URL,
      // }),
    }),
  );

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

  await app.startAllMicroservices();

  await app.listen(process.env.HTTP_PORT || 8443);
}

bootstrap();
