import { Controller, Get, Inject, Req } from '@nestjs/common';
import { Request } from 'express';

import {
  EventPattern,
  Payload,
  Ctx,
  RmqContext,
  ClientProxy,
} from '@nestjs/microservices';

import { ApiTags } from '@nestjs/swagger';

// services
import { TestingService } from './testing.service';

@ApiTags('Testing')
@Controller({
  version: '1',
  path: 'testing',
})
export class TestingController {
  constructor(
    private readonly testingService: TestingService,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

  @Get()
  async getTesting(): Promise<any> {
    const { total, results } = await this.testingService.getTesting();

    return {
      total: total,
      results: results,
    };
  }

  @Get('emit')
  async emitEvent() {
    const eventData = { message: 'Hello from NestJS!' };
    // return this.rabbitMQClient.emit('your_queue_name', eventData);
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

@Controller()
export class RabbitMQListenerController {
  @EventPattern('your_queue_name')
  async handleMessage(@Payload() data: any, @Ctx() context: RmqContext) {
    // const channel = context.getChannelRef();
    // const originalMsg = context.getMessage();

    console.log('Received message:', data);

    // try {
    //   // Process the message
    //   console.log('Received message:', data);
    //   await this.processMessage(data);

    //   // Acknowledge the message
    //   channel.ack(originalMsg);
    // } catch (error) {
    //   // Negative acknowledge the message if processing fails
    //   channel.nack(originalMsg);
    // }
  }

  private async processMessage(data: any) {
    // Implement your message processing logic here
    console.log('Processing message:', data);
    // Add your custom logic to handle the message
  }
}
