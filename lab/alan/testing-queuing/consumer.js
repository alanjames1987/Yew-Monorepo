const Queue = require("bull");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");

  // Create a queue
  const testQueue = new Queue("test-queue", process.env.REDIS_URL);

  console.log("👂 Consumer listening for jobs...");
  console.log("   Press Ctrl+C to stop\n");

  let processedCount = 0;
  let failedCount = 0;

  // Process jobs from the queue
  testQueue.process("process-data", async (job) => {
    if (debug) {
      console.log(`🔄 Processing job ${job.id}:`, job.data.message);
    }

    // Simulate some work
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Simulate random failures (10% chance)
    if (Math.random() < 0.1) {
      throw new Error(`Simulated failure for job ${job.id}`);
    }

    return {
      jobId: job.id,
      processed: true,
      result: `Successfully processed ${job.data.message}`,
      processedAt: new Date().toISOString(),
    };
  });

  // Event handlers
  testQueue.on("completed", (job, result) => {
    processedCount++;
    console.log(`✅ Job ${job.id} completed`);
    if (debug) {
      console.log(`   Result:`, result);
    }
  });

  testQueue.on("failed", (job, err) => {
    failedCount++;
    console.log(`❌ Job ${job.id} failed: ${err.message}`);
    if (debug) {
      console.log(`   Attempts: ${job.attemptsMade}/${job.opts.attempts}`);
    }
  });

  testQueue.on("error", (error) => {
    console.error("❌ Queue error:", error.message);
  });

  // Show stats every 5 seconds
  const statsInterval = setInterval(async () => {
    const jobCounts = await testQueue.getJobCounts();
    console.log("\n📊 Queue statistics:");
    console.log(`  Processed: ${processedCount}`);
    console.log(`  Failed: ${failedCount}`);
    console.log(`  Waiting: ${jobCounts.waiting}`);
    console.log(`  Active: ${jobCounts.active}\n`);
  }, 5000);

  // Graceful shutdown
  process.on("SIGINT", async () => {
    console.log("\n\n🛑 Shutting down consumer...");
    clearInterval(statsInterval);
    await testQueue.close();
    console.log("✅ Consumer stopped");
    process.exit(0);
  });
}

if (require.main === module) {
  main();
}

module.exports = { main };
