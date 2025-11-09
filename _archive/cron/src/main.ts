// import axios from 'axios';

import * as chalk from 'chalk';

// query the API for which integrations need to be pulled to run

// pull the integration data and add it to RabbitMQ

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
  console.log('__________');

  // const payload = new TaskPayload({
  //   userId: 'test',
  //   integration: TaskPayloadIntegrationEnums.GmailGetIds,
  // });

  const payload = new TaskPayloadGmailGetIds({
    userId: 'test',
    page: '',
  });

  console.log(`queuing payload ${chalk.yellow(payload.id)}`);

  await channel.sendToQueue(queue.queue, payload.toBuffer());

  console.log(`queued payload ${chalk.green(payload.id)}`);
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
