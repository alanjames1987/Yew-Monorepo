// import axios from 'axios';

import { CronJob } from 'cron';

function main() {
  // cron job for every 15 minutes
  const job = CronJob.from({
    cronTime: '*/15 * * * *',
    onTick: function () {
      console.log('You will see this message every 15 minutes');
    },
  });

  job.start();
}

main();
