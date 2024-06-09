// // dotenv should be imported first

// import * as dotenv from 'dotenv';

// dotenv.config();

// import { NestFactory } from '@nestjs/core';

// import { ValidationPipe, VersioningType } from '@nestjs/common';

// import { NestExpressApplication } from '@nestjs/platform-express';

// import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

// // configure mongoose error filters

// import { MongooseValidationErrorFilter } from './database/mongoose-error';
// import { MongooseCastErrorFilter } from './database/mongoose-error';
// import { MongoErrorFilter } from './database/mongoose-error';

// // session

// import { default as expressSession } from 'express-session';
// // import { default as RedisClient } from 'ioredis';
// // import RedisStore from 'connect-redis';

// // MongoStore
// // leaving here for reference
// // import { default as MongoStore } from 'connect-mongo';
// // import { MONGODB_CONNECTION_URL } from './database/mongoose-connection';

// // modules

// import { AppModule } from './app.module';

// async function bootstrap() {
//   const app = await NestFactory.create<NestExpressApplication>(AppModule, {
//     // logger: false,
//   });

//   // const redisClient = new RedisClient({
//   //   host: process.env.REDIS_URL,
//   //   port: parseInt(process.env.REDIS_PORT),
//   //   db: parseInt(process.env.REDIS_DB),
//   // });

//   app.use(
//     expressSession({
//       secret: 'secret',
//       resave: false,
//       saveUninitialized: false,
//       // store: new RedisStore({
//       //   client: redisClient,
//       // }),
//       // leaving here for reference
//       // store: new MongoStore({
//       //   mongoUrl: MONGODB_CONNECTION_URL,
//       // }),
//     }),
//   );

//   app.disable('x-powered-by');

//   app.enableVersioning({
//     type: VersioningType.URI,
//   });

//   app.useGlobalPipes(
//     new ValidationPipe({
//       whitelist: true,
//       transform: true,
//     }),
//   );

//   app.useGlobalFilters(new MongooseValidationErrorFilter());
//   app.useGlobalFilters(new MongooseCastErrorFilter());
//   app.useGlobalFilters(new MongoErrorFilter());

//   const config = new DocumentBuilder()
//     .setTitle('Docs')
//     .setDescription('The API documentation.')
//     .setVersion('1.0')
//     .build();

//   const document = SwaggerModule.createDocument(app, config);

//   SwaggerModule.setup('swagger', app, document);

//   await app.listen(process.env.HTTP_PORT || 8443);
// }

// bootstrap();

// express app

import { default as Express } from 'express';

const app = Express();

app.get('/', (req, res) => {
  res.send('Hello World!');
});

app.get('/healthcheck', (req, res) => {
  res.send('OK');
});

app.listen(8443, () => {
  console.log('Example app listening on port 8443!');
});