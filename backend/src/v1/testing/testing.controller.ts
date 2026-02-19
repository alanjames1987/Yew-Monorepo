import { Controller, Get, Req } from '@nestjs/common';
import { Request } from 'express';

import { ApiTags } from '@nestjs/swagger';

// services
import { TestingService } from './testing.service';

@ApiTags('Testing')
@Controller({
  version: '1',
  path: 'testing',
})
export class TestingController {
  constructor(private readonly testingService: TestingService) {}

  @Get()
  async getTesting(): Promise<any> {
    const { total, results } = await this.testingService.getTesting();

    return {
      total: total,
      results: results,
    };
  }

  @Get('session/set')
  async setSession(@Req() req: any): Promise<any> {
    // Set some test values in the session
    req.session.testValue = 'Hello from session!';
    req.session.timestamp = new Date().toISOString();
    req.session.counter = (req.session.counter || 0) + 1;

    return req.session;

    // Force session save to Redis and wait for it
    // return new Promise((resolve, reject) => {
    //   req.session.save((err) => {
    //     if (err) {
    //       reject({
    //         success: false,
    //         error: err.message,
    //         sessionId: req.sessionID,
    //       });
    //     } else {
    //       resolve({
    //         success: true,
    //         message: 'Session values set successfully',
    //         sessionId: req.sessionID,
    //         values: {
    //           testValue: req.session.testValue,
    //           timestamp: req.session.timestamp,
    //           counter: req.session.counter,
    //         },
    //       });
    //     }
    //   });
    // });
  }

  @Get('session/get')
  async getSession(@Req() req: Request): Promise<any> {
    return req.session;
  }
}
