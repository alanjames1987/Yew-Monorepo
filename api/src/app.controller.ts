import { Controller, Get } from '@nestjs/common';

import mongoose, { mongo } from 'mongoose';

import * as argon2 from 'argon2';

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
    let mongodb_uri_hash = '';

    // try {
    //   const mongoDBJSON = JSON.parse(process.env.MONGODB_URI);
    //   mongodb_uri_hash = await argon2.hash(mongoDBJSON.MONGODB_URI);
    // } catch (e) {}

    return {
      mongodb: process.env.MONGODB_URI,
      typeof: typeof process.env.MONGODB_URI,
    };

    // return {
    //   MONGODB_URI: mongodb_uri_hash,
    // };
  }
}

@Controller('statuscheck')
export class StatusCheckController {
  @Get()
  async statusCheck(): Promise<any> {
    return {
      mongooseConnectionReadyState: mongoose.connection.readyState,
    };
  }
}

@Controller('')
export class RootController {
  @Get()
  async root(): Promise<any> {
    return 'yew search';
  }
}
