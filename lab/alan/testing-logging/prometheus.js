const axios = require("axios");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const prometheusUrl = process.env.PROMETHEUS_PUSHGATEWAY_URL;

  if (!prometheusUrl) {
    console.error("❌ PROMETHEUS_PUSHGATEWAY_URL is not set in .env file");
    process.exit(1);
  }

  try {
    const timestamp = Date.now();
    const job = "logging-testing";
    const instance = "test-instance";

    // Prometheus Pushgateway expects metrics in text format (Prometheus exposition format)
    const metrics = [
      `# HELP test_counter_total A test counter metric`,
      `# TYPE test_counter_total counter`,
      `test_counter_total{environment="testing",source="prometheus-test-script"} 1 ${timestamp}`,
      ``,
      `# HELP test_gauge A test gauge metric`,
      `# TYPE test_gauge gauge`,
      `test_gauge{environment="testing",source="prometheus-test-script"} 42.5 ${timestamp}`,
      ``,
      `# HELP test_histogram_seconds A test histogram metric`,
      `# TYPE test_histogram_seconds histogram`,
      `test_histogram_seconds_bucket{le="0.1",environment="testing",source="prometheus-test-script"} 10 ${timestamp}`,
      `test_histogram_seconds_bucket{le="0.5",environment="testing",source="prometheus-test-script"} 25 ${timestamp}`,
      `test_histogram_seconds_bucket{le="1.0",environment="testing",source="prometheus-test-script"} 40 ${timestamp}`,
      `test_histogram_seconds_bucket{le="+Inf",environment="testing",source="prometheus-test-script"} 50 ${timestamp}`,
      `test_histogram_seconds_sum{environment="testing",source="prometheus-test-script"} 20.5 ${timestamp}`,
      `test_histogram_seconds_count{environment="testing",source="prometheus-test-script"} 50 ${timestamp}`,
    ].join("\n");

    if (debug) {
      console.log("Sending to Prometheus Pushgateway URL:", prometheusUrl);
      console.log("Job:", job);
      console.log("Instance:", instance);
      console.log("Metrics:");
      console.log(metrics);
    }

    const response = await axios.post(
      `${prometheusUrl}/metrics/job/${job}/instance/${instance}`,
      metrics,
      {
        headers: {
          "Content-Type": "text/plain",
        },
      }
    );

    console.log("✅ Prometheus metrics push successful");

    if (debug) {
      console.log(`  Status: ${response.status}`);
      console.log(`  Status Text: ${response.statusText}`);
    }
  } catch (error) {
    console.error("❌ Prometheus metrics push failed:", error.message);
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
