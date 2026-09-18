// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

// OpenTelemetry must be initialized before any other imports
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import {
  TRACING_ENABLED as TRACING_ENABLED_CHECK,
  TEMPO_URL,
  SERVICE_NAME as SERVICE_NAME_CONFIG,
  NODE_ENV as NODE_ENV_CONFIG,
  HOSTNAME,
} from './common/config/secrets';

// Initialize OpenTelemetry SDK if tracing is enabled
let sdk: NodeSDK | null = null;
if (TRACING_ENABLED_CHECK) {
  const traceExporter = new OTLPTraceExporter({
    url: `${TEMPO_URL}/v1/traces`,
  });

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: SERVICE_NAME_CONFIG || 'yew-backend',
      environment: NODE_ENV_CONFIG || 'development',
      hostname: HOSTNAME || 'localhost',
    }),
    traceExporter,
    instrumentations: [new HttpInstrumentation(), new NestInstrumentation()],
  });

  sdk.start();

  // Graceful shutdown
  process.on('SIGTERM', () => {
    sdk
      ?.shutdown()
      .then(() => console.log('OpenTelemetry SDK shut down successfully'))
      .catch((error) =>
        console.error('Error shutting down OpenTelemetry SDK', error),
      )
      .finally(() => process.exit(0));
  });
}

import { uuidv7 } from 'uuidv7';

import { Response, NextFunction } from 'express';

import { NestFactory } from '@nestjs/core';

import { ValidationPipe, VersioningType } from '@nestjs/common';

import { NestExpressApplication } from '@nestjs/platform-express';

import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

// session

import { default as expressSession } from 'express-session';
import { default as RedisClient } from 'ioredis';
import RedisStore from 'connect-redis';

// request / response

import { BaseRequest } from './common/dto/requests';

import { ResponseInterceptor } from './common/dto/responses';

// interceptors

import { ContextInterceptor } from './common/context/context.interceptor';
import { MetricsInterceptor } from './common/metrics/metrics.interceptor';
import { TracingInterceptor } from './common/tracing/tracing.interceptor';

// config

import {
  TRACING_ENABLED,
  METRICS_ENABLED,
  REDIS_HOST,
  REDIS_PORT,
  REDIS_PASSWORD,
  REDIS_DB,
  SESSION_SECRET,
  NODE_ENV,
  SESSION_DOMAIN,
  HTTP_PORT,
  CORS_ORIGINS,
  AUTO_MIGRATION,
  MCP_SERVER_ENABLED,
} from './common/config/secrets';

// migrations

import AppDataSource from './config/typeorm.config';
import { esMigrationClient } from './config/es-migration.config';
import { runPendingEsMigrations } from './migrations/es/run-es-migrations';

// modules

import { AppModule } from './app.module';

// experimental MCP server

import { mcpStrategy } from './mcp/mcp.strategy';

/**
 * Runs pending TypeORM migrations before the app starts accepting
 * traffic, using the same DataSource config the `migration-pg:run` CLI
 * script already uses (backend/src/config/typeorm.config.ts) - not a
 * separate migration mechanism, just invoked in-process instead of via
 * the CLI. Gated by AUTO_MIGRATION (see secrets.ts) - defaults on for
 * the homelab/plain-env path, off for AWS/ECS, which runs migrations as
 * its own explicit pipeline step instead (see .gitlab-ci.yml
 * manual-run-production-migration). Runs on a separate, short-lived
 * connection that's closed before the app opens its own via
 * TypeOrmModule.forRoot(), so this never races the app's own DB access
 * against a still-behind schema.
 */
async function runPendingMigrations() {
  console.log('AUTO_MIGRATION enabled - checking for pending migrations...');

  const dataSource = await AppDataSource.initialize();

  try {
    const applied = await dataSource.runMigrations();

    if (applied.length > 0) {
      console.log(
        `Applied ${applied.length} migration(s): ${applied.map((migration) => migration.name).join(', ')}`,
      );
    } else {
      console.log('No pending migrations.');
    }
  } finally {
    await dataSource.destroy();
  }
}

/**
 * ES counterpart to runPendingMigrations() above - same AUTO_MIGRATION
 * gate, same "before the app accepts traffic" placement, same manual
 * pipeline step for AWS/ECS (see .gitlab-ci.yml
 * manual-run-production-migration). Runs after the Postgres migrations:
 * no technical dependency between the two stores, but Postgres is the
 * source of truth and Elasticsearch is derived from it, so establishing
 * the source first is the more sensible default ordering. See
 * src/migrations/es/es-migration.interface.ts for why ES migrations
 * can't mirror Postgres's up/down semantics exactly.
 */
async function runPendingEsMigrationsIfEnabled() {
  console.log('AUTO_MIGRATION enabled - checking for pending ES migrations...');

  const applied = await runPendingEsMigrations(esMigrationClient);

  if (applied.length > 0) {
    console.log(
      `Applied ${applied.length} ES migration(s): ${applied.join(', ')}`,
    );
  } else {
    console.log('No pending ES migrations.');
  }
}

async function bootstrap() {
  if (AUTO_MIGRATION) {
    await runPendingMigrations();
    await runPendingEsMigrationsIfEnabled();
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // logger: false,
  });

  // Express 5 (pulled in by @nestjs/platform-express v11) changed its
  // default query parser from 'extended' (qs, supports bracket-array
  // syntax like ?ids[]=1&ids[]=2) to 'simple' (node's querystring, which
  // doesn't) - array-valued query filters (inUserIntegrationIds,
  // inDomains, etc.) depend on qs's bracket parsing, so opt back into it
  // explicitly rather than silently losing that behavior on the v11 bump.
  app.set('query parser', 'extended');

  // default origins depending on environment
  const defaultOrigins =
    NODE_ENV === 'production'
      ? ['https://app.yewsearch.com']
      : ['http://localhost:5173', 'http://127.0.0.1:5173'];

  // override from env if provided
  const allowedOrigins = CORS_ORIGINS
    ? CORS_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter((o) => o.length > 0)
    : defaultOrigins;

  app.enableCors({
    origin(origin, callback) {
      if (!origin) return callback(null, true); // curl/postman support

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
    ],
  });

  const redisClient = new RedisClient({
    host: REDIS_HOST || 'localhost',
    port: parseInt(REDIS_PORT || '6379'),
    db: parseInt(REDIS_DB || '0'),
    password: REDIS_PASSWORD || undefined,
  });

  // attach a requestId and start for logging each request
  // these are used by the ResponseInterceptor to add more data
  // using app.use because it run the earliest in the lifecycle
  app.use((req: BaseRequest, res: Response, next: NextFunction) => {
    req.requestId = uuidv7();
    req.start = new Date();
    next();
  });

  // Build interceptor array in correct order
  // Order matters: Context -> Tracing -> Metrics -> Response
  const interceptors: any[] = [];

  // ContextInterceptor is always required (stores context in AsyncLocalStorage)
  const contextInterceptor = app.get(ContextInterceptor);
  interceptors.push(contextInterceptor);

  // TracingInterceptor is optional (extracts trace context)
  if (TRACING_ENABLED) {
    const tracingInterceptor = app.get(TracingInterceptor);
    interceptors.push(tracingInterceptor);
  }

  // MetricsInterceptor is optional (records metrics)
  if (METRICS_ENABLED) {
    const metricsInterceptor = app.get(MetricsInterceptor);
    interceptors.push(metricsInterceptor);
  }

  // ResponseInterceptor is always required (adds response metadata)
  const responseInterceptor = new ResponseInterceptor();
  interceptors.push(responseInterceptor);

  // Register all interceptors
  app.useGlobalInterceptors(...interceptors);

  app.use(
    expressSession({
      secret: SESSION_SECRET || 'change-this-in-production',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        // secure: NODE_ENV === 'production',
        // sameSite: NODE_ENV === 'production' ? 'none' : 'lax',
        // NOTE: keep this as secure false since Traefic forwards requets as HTTP and not HTTPS
        secure: false,
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        domain:
          NODE_ENV === 'production'
            ? SESSION_DOMAIN || '.yewsearch.com'
            : undefined,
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

  SwaggerModule.setup('docs', app, document);

  if (MCP_SERVER_ENABLED) {
    mcpStrategy.setHttpAdapter(app.getHttpAdapter());
    app.connectMicroservice({ strategy: mcpStrategy });
  }

  await app.startAllMicroservices();

  await app.listen(HTTP_PORT || 8443);
}

bootstrap();
