import { ClientProxyFactory, Transport } from '@nestjs/microservices';

import { RABBITMQ_CONNECTION_URL } from '../../../config/secrets';

export const USER_INTEGRATION_GMAIL_QUEUE = 'user-integration-gmail.getIds';

export const userIntegrationGmailQueue = {
  provide: USER_INTEGRATION_GMAIL_QUEUE,
  useFactory: () => {
    return ClientProxyFactory.create({
      transport: Transport.RMQ,
      options: {
        urls: [RABBITMQ_CONNECTION_URL],
        queue: USER_INTEGRATION_GMAIL_QUEUE,
        queueOptions: {
          durable: false,
        },
      },
    });
  },
};
