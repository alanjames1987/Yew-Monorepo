import { createRequire } from 'module';
import * as path from 'path';

import * as argon2 from 'argon2';

import { Controller, Get, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

// DTOs
import { BaseOneResponseDTO } from './common/dto/responses';

// secrets
import {
  MONGODB_CONNECTION_URL,
  RABBITMQ_CONNECTION_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} from './common/config/secrets';

@Controller('healthcheck')
export class HealthCheckController {
  @Get()
  async healthcheck(): Promise<any> {
    return 'OK';
  }
}

@Controller('secretcheck')
export class SecretCheckController {
  @Get()
  async secretcheck(): Promise<any> {
    let mongoDBURIHash = '';
    let rabbitmqURIHash = '';
    let googleClientIDHash = '';
    let googleClientSecretHash = '';
    let googleRedirectURIHash = '';

    try {
      mongoDBURIHash = await argon2.hash(MONGODB_CONNECTION_URL);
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
        mongoDBURIHash: mongoDBURIHash,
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
  constructor(@InjectConnection() private mongoDBConnection: Connection) {}

  @Get()
  async databasecheck(): Promise<any> {
    return {
      mongoDBConnectionReadyState: this.mongoDBConnection.readyState,
      mongoDBConnectionName: this.mongoDBConnection.name,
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
