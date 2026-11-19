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
import { CustomLoggerService } from './common/logger/logger.service';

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
  PURPOSE,
} from './common/config/secrets';

// modules

import { AppModule } from './app.module';
import { IntegrationWorkerModule } from './integration/_polling/integration-worker.module';
import { applyInternalWorkerBodyLimits } from './v1/internal-worker/internal-worker.http';

// MCP server

import { mcpStrategy } from './mcp/mcp.strategy';

async function bootstrapApi() {
  // Migrations (Postgres and OpenSearch) run as their own step before
  // this process ever starts - see the Dockerfile CMD - not in-process
  // here. Matches how n8n/Nextcloud run migrations unconditionally at
  // boot for self-hosted deployments: a shell-level step, not an
  // app-level flag that could silently decide not to run.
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

  // Without this, req.ip falls back to the raw TCP socket's remote
  // address, which behind Traefik is always Traefik's own container IP
  // on the docker network (e.g. "::ffff:172.23.0.18") - identical for
  // every request, not the real client. `1` trusts exactly one reverse
  // -proxy hop (Traefik), matching the actual deployment topology, so
  // req.ip is parsed from the X-Forwarded-For header Traefik sets
  // instead. Trello card UCLTPncv.
  app.set('trust proxy', 1);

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

      // Don't error out here - that aborts the request outright (as a
      // 500), not just the cross-origin JS visibility CORS is meant to
      // police. Browsers attach Origin on same-origin POST navigations
      // too (CSRF hardening, unrelated to CORS), and the backend's own
      // self-hosted oauth-flow pages (see OauthFlowController) post back
      // to themselves - those must still complete normally even though
      // their Origin isn't the SPA's. Passing `false` here just omits
      // the Access-Control-Allow-Origin header, which is all a real
      // disallowed cross-origin fetch needs to be blocked by the browser.
      return callback(null, false);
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

  // Large-body parser for the internal worker API's results route.
  applyInternalWorkerBodyLimits(app);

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

  mcpStrategy.setHttpAdapter(app.getHttpAdapter());
  app.connectMicroservice({ strategy: mcpStrategy });

  await app.startAllMicroservices();

  await app.listen(HTTP_PORT || 8443);

  // Startup version log, pushed to Loki so every service's running version
  // is filterable in one place (event="service.version"). Trello card
  // 3D7Vh00s.
  app
    .get(CustomLoggerService)
    .logServiceVersion(process.env.APP_VERSION || 'unknown');

  // Nothing closed the app or its HTTP server on shutdown before this -
  // the only existing signal handling was OpenTelemetry's own, scoped to
  // its own SDK. enableShutdownHooks() makes Nest's module lifecycle
  // hooks (closing the Postgres/TypeORM connection, etc.) actually run
  // during app.close(). closeAllConnections() is still needed on top of
  // that: http.Server.close() alone only stops accepting new
  // connections, it waits indefinitely for existing ones to end
  // naturally - with long-lived SSE connections (GET /search/agent, GET
  // /search/summary) potentially open for minutes, that made the port
  // appear to never release. Trello card gOaIaVmj.
  app.enableShutdownHooks();
  const httpServer = app.getHttpAdapter().getHttpServer();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    httpServer.closeAllConnections();
    await app.close();

    if (sdk) {
      await sdk
        .shutdown()
        .then(() => console.log('OpenTelemetry SDK shut down successfully'))
        .catch((error) =>
          console.error('Error shutting down OpenTelemetry SDK', error),
        );
    }

    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

/**
 * PURPOSE=integration (Epic Ur41rC5J, Phase 4): only the integration task
 * worker. No HTTP server, and IntegrationWorkerModule loads no database,
 * OpenSearch or Redis module - backend data comes from the internal worker
 * API at BACKEND_INTERNAL_URL. Migrations are skipped for this purpose (see
 * the Dockerfile CMD).
 */
async function bootstrapIntegrationWorker() {
  const app = await NestFactory.createApplicationContext(
    IntegrationWorkerModule,
  );

  app
    .get(CustomLoggerService)
    .logServiceVersion(process.env.APP_VERSION || 'unknown');

  app.enableShutdownHooks();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    // Stops the Hatchet worker (TaskRunnerService.onModuleDestroy).
    await app.close();

    if (sdk) {
      await sdk
        .shutdown()
        .catch((error) =>
          console.error('Error shutting down OpenTelemetry SDK', error),
        );
    }

    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (PURPOSE === 'integration') {
  bootstrapIntegrationWorker();
} else {
  bootstrapApi();
}
