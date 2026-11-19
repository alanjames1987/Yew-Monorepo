// dotenv should be imported first - same as main.ts

import * as dotenv from 'dotenv';

dotenv.config();

import * as fs from 'fs';
import * as path from 'path';

import { NestFactory } from '@nestjs/core';
import { VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

import { AppModule } from './app.module';

/**
 * One-shot OpenAPI spec dump, for the standalone api-docs image
 * (backend/Dockerfile.api-docs) - not part of the running backend's own
 * bootstrap (main.ts). Still requires a real Postgres/Redis connection to
 * compile AppModule, same as main.ts and the e2e test harness - there is
 * no lighter path, since TypeOrmModule and the Redis client (RedisModule,
 * CredentialModule) connect during module init regardless of what runs
 * after. Mirrors main.ts's Swagger setup
 * (title/description/version, URI versioning) so the generated paths
 * match what the live backend would serve at /docs-json.
 */
async function generate() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
  });

  app.enableVersioning({
    type: VersioningType.URI,
  });

  const config = new DocumentBuilder()
    .setTitle('Docs')
    .setDescription('The API documentation.')
    .setVersion('1.0')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  const outputPath = path.join(process.cwd(), 'openapi.json');

  fs.writeFileSync(outputPath, JSON.stringify(document, null, 2));

  console.log(`Wrote OpenAPI spec to ${outputPath}`);

  await app.close();
}

generate()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Failed to generate OpenAPI spec:', error);
    process.exit(1);
  });
