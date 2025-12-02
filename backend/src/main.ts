// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

import { uuidv7 } from 'uuidv7';

import { Response, NextFunction } from 'express';

import { NestFactory } from '@nestjs/core';

import { ValidationPipe, VersioningType } from '@nestjs/common';

// import { Transport } from '@nestjs/microservices';

import { NestExpressApplication } from '@nestjs/platform-express';

import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

import { BaseRequest } from './common/dto/requests';

import { ResponseInterceptor } from './common/dto/responses';

// interceptors

import { ContextInterceptor } from './common/context/context.interceptor';
import { MetricsInterceptor } from './common/metrics/metrics.interceptor';
import { TracingInterceptor } from './common/tracing/tracing.interceptor';

// session

import { default as expressSession } from 'express-session';
import { default as RedisClient } from 'ioredis';
import RedisStore from 'connect-redis';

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

  const redisClient = new RedisClient({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    db: parseInt(process.env.REDIS_DB || '0'),
    password: process.env.REDIS_PASSWORD || undefined,
  });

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
    app.get(ContextInterceptor), // 1. Store context in AsyncLocalStorage FIRST
    app.get(TracingInterceptor), // 2. Extract trace context
    app.get(MetricsInterceptor), // 3. Record metrics
    new ResponseInterceptor(), // 4. Add response metadata
  );

  app.use(
    expressSession({
      secret: process.env.SESSION_SECRET || 'change-this-in-production',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        domain: process.env.SESSION_DOMAIN || undefined,
      },
      store: new RedisStore({
        client: redisClient,
        prefix: 'sess:',
      }),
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
