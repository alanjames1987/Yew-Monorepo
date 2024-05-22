/*
The purpose of this file is start the ETL process
The process will listen on a AMQP queue and pull in the tasks to run
*/

/*
Each task will have the following format:
{
    "id": String,
    "data": {
        integration: String,
        user_id: String,
        userAccessToken: String,
        userRefreshToken: String,
        responseURL: String,
    }
    "created": "2020-01-01T00:00:00.000Z",
    "updated": "2020-01-01T00:00:00.000Z",
}

data.integration are limited to the directories in the integrations directory
and current can have the following values:
"gmail",
"google_calendar",

data.user_id is the user id of the user that is running the integration

data.userAccessToken is the access token for the user

data.userRefreshToken is the refresh token for the user

data.responseURL is the URL to send the response of the integration to
this will usually be an API in out main API system
*/

/*
The process will listen for tasks
It will then select an integration to run based on the data.integration
It will pass the integration the user id, access token, refresh token, and responseURL

The integration will then run, pulling in the data from the user

It will then send the response back to the main process (here)

The main process will then make the call to the responseURL
*/

import * as dotenv from 'dotenv';

import * as amqp from 'amqplib/callback_api';

import axios from 'axios';

dotenv.config();

// integrations

import { Integration as GmailIntegration } from './integrations/gmail';
import { Integration as GoogleCalendarIntegration } from './integrations/google_calendar';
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
  // connect to the amqp queue
  const connection = await amqp.connect(process.env.AMQP_URL);

  // create the channel
  const channel = await connection.createChannel();

  // create the exchange
  const exchange = await channel.assertExchange(
    process.env.AMQP_CHANNEL,
    'direct',
    {
      durable: true,
    },
  );

  /// create the queue
  const queue = await channel.assertQueue(process.env.AMQP_QUEUE, {
    durable: true,
    exclusive: false,
    arguments: {
      'x-message-deduplication': true,
      'x-max-priority': 10,
      'x-queue-mode': 'lazy',
    },
  });

  // listen for messages on the queue
  channel.consume(queue.queue, async (message) => {
    const data = JSON.parse(message.content.toString());

    // select the integration to run

    // if the integration is not found, nack the message
    if (!integrations[data.integration]) {
      channel.nack(message);
      return;
    }

    // if the integration is found, select it and run it
    const integration = integrations[data.integration];

    const response = await integration.run(data);

    // wait for the response to be sent back to the main process

    if (response.status === 'failed') {
      // requeue the message
      channel.nack(message);
    }

    // send the response to the responseURL with axios
    await axios.post(data.responseURL, response);

    channel.ack(message);
  });
}

main();
