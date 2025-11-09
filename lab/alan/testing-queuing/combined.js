const Queue = require("bull");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const jobCount =
    parseInt(
      process.argv.find((arg) => arg.startsWith("--count="))?.split("=")[1],
    ) || 10;

  // Create a queue
  const testQueue = new Queue("test-queue", process.env.REDIS_URL);

  console.log("🚀 Bull Queue Test - Producer & Consumer");
  console.log("========================================\n");

  let processedCount = 0;
  let failedCount = 0;

  try {
    // Set up the consumer/processor
    testQueue.process("process-data", async (job) => {
      if (debug) {
        console.log(`  🔄 Processing job ${job.id}: ${job.data.message}`);
      }

      // Simulate work (random duration 500-2000ms)
      const workDuration = 500 + Math.random() * 1500;
      await new Promise((resolve) => setTimeout(resolve, workDuration));

      // Simulate occasional failures (5% chance)
      if (Math.random() < 0.05) {
        throw new Error(`Simulated failure for job ${job.id}`);
      }

      return {
        jobId: job.id,
        processed: true,
        result: `Processed ${job.data.data.action} for ${job.data.data.user}`,
        duration: Math.round(workDuration),
      };
    });

    // Event handlers
    testQueue.on("completed", (job, result) => {
      processedCount++;
      console.log(`✅ Completed job ${job.id} (${result.duration}ms)`);
    });

    testQueue.on("failed", (job, err) => {
      failedCount++;
      console.log(`❌ Failed job ${job.id}: ${err.message}`);
      if (job.attemptsMade < job.opts.attempts) {
        console.log(
          `   ⏳ Will retry (attempt ${job.attemptsMade + 1}/${job.opts.attempts})`,
        );
      }
    });

    // Add jobs to the queue
    console.log(`📤 Adding ${jobCount} jobs to queue...\n`);

    const jobs = [];
    for (let i = 1; i <= jobCount; i++) {
      const job = await testQueue.add(
        "process-data",
        {
          id: i,
          message: `Integration poll #${i}`,
          timestamp: new Date().toISOString(),
          data: {
            user: `user-${Math.ceil(i / 2)}`,
            action: ["fetch_gmail", "fetch_slack", "fetch_ftp"][i % 3],
            integrationId: `int-${i}`,
          },
        },
        {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 1000,
          },
        },
      );
      jobs.push(job);
    }

    console.log(`✅ Added ${jobs.length} jobs\n`);

    // Wait for all jobs to complete or fail
    console.log("⏳ Processing jobs...\n");

    await new Promise((resolve) => {
      const checkInterval = setInterval(async () => {
        const jobCounts = await testQueue.getJobCounts();

        if (debug) {
          console.log(
            `   Active: ${jobCounts.active}, Waiting: ${jobCounts.waiting}`,
          );
        }

        // All jobs processed when nothing is active or waiting
        if (jobCounts.active === 0 && jobCounts.waiting === 0) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 500);
    });

    // Final statistics
    console.log("\n\n📊 Final Statistics:");
    console.log("====================");
    console.log(`  Total jobs: ${jobCount}`);
    console.log(`  ✅ Completed: ${processedCount}`);
    console.log(`  ❌ Failed: ${failedCount}`);
    console.log(
      `  Success rate: ${((processedCount / jobCount) * 100).toFixed(1)}%`,
    );

    const jobCounts = await testQueue.getJobCounts();
    console.log(`\n  Queue state:`);
    console.log(`    Completed: ${jobCounts.completed}`);
    console.log(`    Failed: ${jobCounts.failed}`);
    console.log(`    Active: ${jobCounts.active}`);
    console.log(`    Waiting: ${jobCounts.waiting}`);
  } catch (error) {
    console.error("\n❌ Test failed:", error.message);
    process.exit(1);
  } finally {
    await testQueue.close();
    console.log("\n✅ Test completed\n");
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
