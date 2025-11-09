// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

import * as amqp from 'amqplib';

export const RABBIT_MQ_CONNECTION_URL = `${process.env.AMQP_PROTOCOL}://${process.env.AMQP_USERNAME}:${process.env.AMQP_PASSWORD}@${process.env.AMQP_URL}:${process.env.AMQP_PORT}`;

export async function init() {
  const connection = await amqp.connect(RABBIT_MQ_CONNECTION_URL);

  const channel = await connection.createChannel();

  // create the exchange
  // const exchange = await channel.assertExchange(
  //   process.env.AMQP_CHANNEL,
  //   'direct',
  //   {
  //     durable: true,
  //   },
  // );

  const queue = await channel.assertQueue(process.env.AMQP_QUEUE, {
    durable: true,
    exclusive: false,
    arguments: {
      'x-message-deduplication': true,
      'x-max-priority': 10,
      'x-queue-mode': 'lazy',
    },
  });

  return {
    connection,
    channel,
    queue,
  };
}
