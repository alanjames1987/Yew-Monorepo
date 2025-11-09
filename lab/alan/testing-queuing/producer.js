const Queue = require("bull");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const count =
    parseInt(
      process.argv.find((arg) => arg.startsWith("--count="))?.split("=")[1],
    ) || 5;

  // Create a queue
  const testQueue = new Queue("test-queue", process.env.REDIS_URL);

  try {
    console.log(`📤 Sending ${count} jobs to the queue...`);

    // Add jobs to the queue
    for (let i = 1; i <= count; i++) {
      const job = await testQueue.add(
        "process-data",
        {
          id: i,
          message: `Test job ${i}`,
          timestamp: new Date().toISOString(),
          data: {
            user: `user-${i}`,
            action: "fetch_content",
          },
        },
        {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 2000,
          },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      );

      if (debug) {
        console.log(`  ✓ Job ${job.id} added: ${job.data.message}`);
      }
    }

    console.log(`✅ Successfully added ${count} jobs to the queue`);

    // Show queue stats
    const jobCounts = await testQueue.getJobCounts();
    console.log("\n📊 Queue statistics:");
    console.log(`  Waiting: ${jobCounts.waiting}`);
    console.log(`  Active: ${jobCounts.active}`);
    console.log(`  Completed: ${jobCounts.completed}`);
    console.log(`  Failed: ${jobCounts.failed}`);
  } catch (error) {
    console.error("❌ Producer failed:", error.message);
    process.exit(1);
  } finally {
    await testQueue.close();
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
