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
    const timestamp = Date.now() * 1000000;

    const payload = {
      streams: [
        {
          stream: {
            job: "logging-testing",
            level: "info",
            source: "loki-test-script",
          },
          values: [
            [
              timestamp.toString(),
              JSON.stringify({
                message: "Test log message from loki.js",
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
      headers: {
        "Content-Type": "application/json",
      },
    });

    console.log("✅ Loki logging successful");

    if (debug) {
      console.log(`  Status: ${response.status}`);
      console.log(`  Status Text: ${response.statusText}`);
    }
  } catch (error) {
    console.error("❌ Loki logging failed:", error.message);
    if (debug && error.response) {
      console.error(`  Status: ${error.response.status}`);
      console.error(`  Data:`, error.response.data);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
