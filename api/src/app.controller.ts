import { Controller, Get } from '@nestjs/common';

@Controller('healthcheck')
export class HealthCheckController {
  @Get()
  healthcheck(): any {
    return 'OK';
  }
}

@Controller('secretcheck')
export class SecretCheckController {
  @Get()
  secretCheck(): any {
    return {
      // TODO: remove this
      // at this stage of deployment the secret is not set
      // this is to test that the secret is being injected by the ECS task
      MONGODB_URI: process.env.MONGODB_URI,
    };
  }
}

@Controller('')
export class RootController {
  @Get()
  root(): any {
    return 'yew search';
  }
}
