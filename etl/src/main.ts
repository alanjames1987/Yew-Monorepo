/*
The purpose of this file is start the ETL process
The process will listen on a AMQP queue and pull in the tasks to run
Currently this system is only using one queue
Each task will trigger a specific integration
TODO: once we need it we should have a separate queue for each integration
*/

/*
Each task will have a slightly different format
This is the base format
{
    "id": String,
    "data": {
        integration: String,
        accessToken: String,
        refreshToken: String,
        // the id of the record to stop at.
        // the ETL system will download records from the current time until it reaches this ID
        stopId: String,
        // the URL of the server to send the response back to
        // the ETL system will create a response payload and sent it to this URL
        // this URL will be a server that stores the data
        responseURL: String,
    }
    "created": "2020-01-01T00:00:00.000Z",
    "updated": "2020-01-01T00:00:00.000Z",
}

To determine the exact structure of the data for a specific integration
Check the integrations directory

data.integration are limited to the directories in the integrations directory
and current can have the following values:
"gmail.getIds",
"gmail.getMessages",
*/

/*
The process will listen for tasks
It will then select an integration to run based on the data.integration
It will pass the integration the data object

The integration will then run, pulling in needed data from the API server using references in the data object

It will run until it reaches the stopId

If there is no stopId, it will run until it reaches the end of the data

It will then send the response back to the main process (here)

The main process will then call the responseURL with the response
*/

// dotenv should be imported first

import * as dotenv from 'dotenv';

dotenv.config();

// import axios from 'axios';

import * as chalk from 'chalk';

import { TaskPayload } from '../../_payloads/src/task.payload';

import { init } from './database/db';

// integrations

import { Integration as GmailIntegration } from './integrations/gmail';
import { Integration as GoogleCalendarIntegration } from './integrations/google-calendar';
import { Integration as SFTPIntegration } from './integrations/sftp';
import { Integration as RSyncIntegration } from './integrations/rsync';

const gmailIntegration = new GmailIntegration({});
const googleCalendarIntegration = new GoogleCalendarIntegration({});
const sftpIntegration = new SFTPIntegration({});
const rsyncIntegration = new RSyncIntegration({});

const integrations = {
  gmail: gmailIntegration,
  google_calendar: googleCalendarIntegration,
  sftp: sftpIntegration,
  rsync: rsyncIntegration,
};

async function main() {
  const value = await init();

  const channel = value.channel;
  const queue = value.queue;

  // configure the integrations with the channel and queue
  // this is so integrations can queue follow up tasks
  for (const integration in integrations) {
    integrations[integration].configure({
      channel: channel,
      queue: queue.queue,
    });
  }

  // handle only one message at a time
  // TODO: make this configurable
  // channel.prefetch(1);

  // listen for messages on the queue
  channel.consume(queue.queue, async (message) => {
    console.log('__________');

    const payload = TaskPayload.fromBuffer(message.content);

    console.log(`receiving payload ${chalk.yellow(payload.id)}`);

    // select the integration to run

    if (!payload.integration) {
      channel.ack(message);
      // TODO: log the error
      console.log(`${chalk.red('error:')} no integration found`);
      return;
    }

    const integration = payload.integration.split('.')[0];
    const action = payload.integration.split('.')[1];

    console.log(`searching for integration ${chalk.cyan(integration)}`);

    // if the integration is not found, nack the message
    if (!integrations[integration]) {
      channel.ack(message);
      // TODO: log the error
      console.log(
        `${chalk.red('error:')} integration ${chalk.cyan(integration)} not found`,
      );
      return;
    }

    console.log(`selecting integration ${chalk.cyan(integration)}`);

    console.log(`searching for action ${chalk.blue(action)}`);

    // check if the action is is found within the integration
    if (!integrations[integration][action]) {
      channel.ack(message);
      // TODO: log the error
      console.log(
        `${chalk.red('error:')} action ${chalk.blue(action)} not found in integration ${chalk.cyan(integration)}`,
      );
      return;
    }

    console.log(`selecting action ${chalk.blue(action)}`);

    console.log(
      `running integration ${chalk.cyan(integration)}.${chalk.blue(action)}`,
    );

    // if the integration is found, select it and run it
    const response = await integrations[integration][action](payload);

    // wait for the response to be sent back to the main process

    if (response.status === 'failed') {
      channel.nack(message);
      // TODO: log the error
      console.log(
        `${chalk.red('error:')} failed to run integration ${chalk.cyan(integration)}.${chalk.blue(action)} for payload ${chalk.yellow(payload.id)}`,
      );
      return;
    }

    console.log(`completing payload ${chalk.green(payload.id)}`);

    // send the response to API server with axios
    // await axios.post(????, response);

    // if(integration === 'gmail' && action === 'getIds') {
      channel.ack(message);
    // }
  });
}

main();
