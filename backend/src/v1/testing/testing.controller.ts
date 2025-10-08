import { Controller, Get, Inject } from '@nestjs/common';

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
