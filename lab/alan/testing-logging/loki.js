const axios = require("axios");
require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const lokiUrl = process.env.LOKI_URL;

  if (!lokiUrl) {
    console.error("❌ LOKI_URL is not set in .env file");
    process.exit(1);
  }

  try {
    // ✅ Use BigInt to prevent precision loss and ensure UTC epoch nanoseconds
    const timestamp = (BigInt(Date.now()) * 1000000n).toString();

    const payload = {
      streams: [
        {
          stream: {
            job: "logging-testing",
            level: "info",
            source: "loki-test-script",
            service_name: "logging-testing", // optional but nice to include
          },
          values: [
            [
              timestamp,
              JSON.stringify({
                message: "Test log message from loki.js",
                // ✅ Always ISO 8601 UTC string
                timestamp: new Date().toISOString(),
                environment: "testing",
                testRun: true,
              }),
            ],
          ],
        },
      ],
    };

    if (debug) {
      console.log("Sending to Loki URL:", lokiUrl);
      console.log("Payload:", JSON.stringify(payload, null, 2));
    }

    const response = await axios.post(`${lokiUrl}/loki/api/v1/push`, payload, {
      headers: { "Content-Type": "application/json" },
    });

    console.log("✅ Loki logging successful");

    if (debug) {
      console.log(`  Status: ${response.status}`);
      console.log(`  Status Text: ${response.statusText}`);
      console.log(`  Sent timestamp (UTC): ${new Date().toISOString()}`);
    }
  } catch (error) {
    console.error("❌ Loki logging failed:", error.message);
    if (debug && error.response) {
      console.error(`  Status: ${error.response.status}`);
      console.error("  Data:", error.response.data);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
