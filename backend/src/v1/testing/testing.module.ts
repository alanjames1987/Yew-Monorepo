import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';

// controllers
import {
  TestingController,
  RabbitMQListenerController,
} from './testing.controller';

// services
import { TestingService } from './testing.service';

import { RABBITMQ_CONNECTION_URL } from '../../common/config/secrets';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'RABBITMQ_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_CONNECTION_URL],
          queue: 'your_queue_name',
          queueOptions: {
            durable: false,
          },
        },
      },
    ]),
  ],
  controllers: [TestingController, RabbitMQListenerController],
  providers: [TestingService],
})
export class TestingModule {}
