import { createRequire } from 'module';
import * as path from 'path';

import * as argon2 from 'argon2';

import { Response } from 'express';
import { Controller, Get, Injectable, Res } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// DTOs
import { BaseOneResponseDTO } from './common/dto/responses';

// secrets
import {
  POSTGRES_URL,
  RABBITMQ_CONNECTION_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} from './common/config/secrets';

@Controller('healthcheck')
export class HealthCheckController {
  @Get()
  async healthcheck(@Res() res: Response): Promise<any> {
    res.send('OK');
  }
}

@Controller('secretcheck')
export class SecretCheckController {
  @Get()
  async secretcheck(): Promise<any> {
    let postgresURIHash = '';
    let rabbitmqURIHash = '';
    let googleClientIDHash = '';
    let googleClientSecretHash = '';
    let googleRedirectURIHash = '';

    try {
      postgresURIHash = await argon2.hash(POSTGRES_URL);
    } catch (e) {}

    try {
      rabbitmqURIHash = await argon2.hash(RABBITMQ_CONNECTION_URL);
    } catch (e) {}

    try {
      googleClientIDHash = await argon2.hash(GOOGLE_CLIENT_ID);
    } catch (e) {}

    try {
      googleClientSecretHash = await argon2.hash(GOOGLE_CLIENT_SECRET);
    } catch (e) {}

    try {
      googleRedirectURIHash = await argon2.hash(GOOGLE_REDIRECT_URI);
    } catch (e) {}

    return new BaseOneResponseDTO({
      operation: 'check.secret',
      result: {
        postgresURIHash: postgresURIHash,
        rabbitmqURIHash: rabbitmqURIHash,
        googleClientIDHash: googleClientIDHash,
        googleClientSecretHash: googleClientSecretHash,
        googleRedirectURIHash: googleRedirectURIHash,
      },
    });
  }
}

@Injectable()
@Controller('databasecheck')
export class DatabaseCheckController {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  @Get()
  async databasecheck(): Promise<any> {
    return {
      postgresIsInitialized: this.dataSource.isInitialized,
      postgresDatabase: this.dataSource.options.database,
      postgresType: this.dataSource.options.type,
    };
  }
}

@Injectable()
@Controller('integrationcheck')
export class IntegrationCheckController {
  constructor() {}

  @Get()
  async integrationcheck(): Promise<any> {
    const integrationPath = path.join(
      __dirname,
      '../../integrations/hello-world',
    );
    const requireFromIntegration = createRequire(integrationPath);
    const integration = requireFromIntegration('./dist/main.js');
    const result = integration.IntegrationClass;
    console.log(result);
  }
}

@Controller('')
export class RootController {
  @Get()
  async root(): Promise<any> {
    return '';
  }
}
