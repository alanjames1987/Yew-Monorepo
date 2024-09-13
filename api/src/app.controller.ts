import { Controller, Get } from '@nestjs/common';

import * as argon2 from 'argon2';

// DTOs

import { BaseOneResponseDTO } from './dto/responses';

// secrets

import {
  MONGODB_CONNECTION_URL,
  RABBITMQ_CONNECTION_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} from './config/secrets';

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
  async secretCheck(): Promise<any> {
    const mongoDBURIHash = await argon2.hash(MONGODB_CONNECTION_URL);
    const rabbitmqURIHash = await argon2.hash(RABBITMQ_CONNECTION_URL);
    const googleClientIDHash = await argon2.hash(GOOGLE_CLIENT_ID);
    const googleClientSecretHash = await argon2.hash(GOOGLE_CLIENT_SECRET);
    const googleRedirectURIHash = await argon2.hash(GOOGLE_REDIRECT_URI);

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

@Controller('')
export class RootController {
  @Get()
  async root(): Promise<any> {
    return '';
  }
}
