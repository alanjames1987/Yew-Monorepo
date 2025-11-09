// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

import { init } from '../src/database/db';

// import the shared TaskPayload class
// this is used in CRON and ETL
import { TaskPayload } from '../../_payloads/src/task.payload';

describe('Main (e2e)', () => {
  let connection;
  let channel;
  let queue;

  beforeAll(async () => {
    const value = await init();
    connection = value.connection;
    channel = value.channel;
    queue = value.queue;
  });

  afterAll(async () => {
    await channel.purgeQueue(queue.queue);
    await connection.close();
  });

  it.skip('should create a new RabbitMQ queue', async () => {
    expect(queue.queue).toBe('tasks');
  });

  it.skip('should create a new task in the RabbitMQ queue', async () => {
    const payload = new TaskPayload({
      userId: 'test',
      accessToken: 'test',
      refreshToken: 'test',
      responseURL: 'test',
    });

    await channel.sendToQueue(queue.queue, payload.toBuffer());
  });

  it('should listen to a RabbitMQ queue', async () => {
    await channel.consume(queue.queue, async (message) => {
      console.log(message.content.toString);
    });
  });
});
