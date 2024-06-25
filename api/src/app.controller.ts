import { Controller, Get } from '@nestjs/common';

import mongoose from 'mongoose';

import * as argon2 from 'argon2';

// DTOs

import { BaseOneResponseDTO } from './dto/responses';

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
    let mongoDBURIHash = '';

    try {
      const mongoDBJSON = JSON.parse(process.env.MONGODB_URI);
      mongoDBURIHash = await argon2.hash(mongoDBJSON.MONGODB_URI);
    } catch (e) {}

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
