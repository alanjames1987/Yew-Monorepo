import { Controller, Get } from '@nestjs/common';

import mongoose from 'mongoose';

import * as argon2 from 'argon2';

// DTOs

import { BaseOneResponseDTO } from './dto/responses';

// MongoDB connection

import { MONGODB_CONNECTION_URL } from './database/mongoose-connection';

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
    let mongoDBURIHash = await argon2.hash(MONGODB_CONNECTION_URL);

    return new BaseOneResponseDTO({
      operation: 'check.secret',
      result: {
        mongoDBURIHash: mongoDBURIHash,
      },
    });
  }
}

@Controller('statuscheck')
export class StatusCheckController {
  @Get()
  async statusCheck(): Promise<any> {
    return new BaseOneResponseDTO({
      operation: 'check.status',
      result: {
        mongooseConnectionReadyState: mongoose.connection.readyState,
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
