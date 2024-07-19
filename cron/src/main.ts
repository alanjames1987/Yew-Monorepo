// import axios from 'axios';

// query the API for which integrations need to be pulled to run

// pull the integration data and add it to RabbitMQ

// TODO: stream over the data

import { CronJob } from 'cron';

import { init } from '../../etl/src/database/db';

import {
  TaskPayload,
  TaskPayloadIntegrationEnums,
  TaskPayloadGmailGetIds,
  TaskPayloadGmailGetMessages,
} from '../../_payloads/src/task.payload';

let channel;
let queue;

async function sendPayload() {
  // const payload = new TaskPayload({
  //   userId: 'test',
  //   integration: TaskPayloadIntegrationEnums.GmailGetIds,
  // });

  const payload = new TaskPayloadGmailGetIds({
    userId: 'test',
  });

  console.log(`sending payload ${payload.id}`);

  await channel.sendToQueue(queue.queue, payload.toBuffer());
}

async function main() {
  const value = await init();

  channel = value.channel;

  queue = value.queue;

  sendPayload();

  // cron job for every 15 minutes
  // TODO: make this configurable
  const job = CronJob.from({
    cronTime: '*/1 * * * *',
    onTick: async function () {
      sendPayload();
      console.log('You will see this message every 1 minutes');
    },
  });

  job.start();
}

main();
