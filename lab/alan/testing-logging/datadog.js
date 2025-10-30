const { client, v2 } = require("@datadog/datadog-api-client");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const apiKey = process.env.DATADOG_API_KEY;
  const site = process.env.DATADOG_SITE || "datadoghq.com";

  if (!apiKey) {
    console.error("❌ DATADOG_API_KEY is not set in .env file");
    process.exit(1);
  }

  try {
    const configuration = client.createConfiguration({
      authMethods: {
        apiKeyAuth: apiKey,
      },
    });
    client.setServerVariables(configuration, {
      site: site,
    });

    const logsApi = new v2.LogsApi(configuration);

    const logItems = [
      {
        ddsource: "logging-testing",
        ddtags: "env:testing,source:datadog-test-script",
        hostname: "test-host",
        message: "Test log message from datadog.js",
        service: "logging-testing",
        timestamp: new Date().toISOString(),
        level: "info",
        attributes: {
          testRun: true,
          environment: "testing",
        },
      },
    ];

    if (debug) {
      console.log("Sending to Datadog site:", site);
      console.log("Log items:", JSON.stringify(logItems, null, 2));
    }

    const params = {
      body: logItems,
    };

    await logsApi.submitLog(params);

    console.log("✅ Datadog logging successful");

    if (debug) {
      console.log(`  Site: ${site}`);
      console.log(`  Logs sent: ${logItems.length}`);
    }
  } catch (error) {
    console.error("❌ Datadog logging failed:", error.message);
    if (debug && error.response) {
      console.error(`  Status: ${error.response.status}`);
      console.error(`  Body:`, error.response.body);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
