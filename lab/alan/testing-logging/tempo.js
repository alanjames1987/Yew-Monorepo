const axios = require("axios");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const tempoUrl = process.env.TEMPO_OTLP_HTTP_URL;

  if (!tempoUrl) {
    console.error("❌ TEMPO_OTLP_HTTP_URL is not set in .env file");
    process.exit(1);
  }

  try {
    const now = Date.now();
    const startTimeNanos = now * 1000000; // Convert to nanoseconds
    const endTimeNanos = startTimeNanos + 100000000; // Add 100ms duration

    // Generate random trace and span IDs (16 bytes hex for trace, 8 bytes hex for span)
    const traceId = Array.from({ length: 32 }, () =>
      Math.floor(Math.random() * 16).toString(16)
    ).join("");
    const spanId = Array.from({ length: 16 }, () =>
      Math.floor(Math.random() * 16).toString(16)
    ).join("");

    // OTLP JSON format for traces
    const payload = {
      resourceSpans: [
        {
          resource: {
            attributes: [
              {
                key: "service.name",
                value: { stringValue: "logging-testing" },
              },
              {
                key: "service.version",
                value: { stringValue: "1.0.0" },
              },
              {
                key: "environment",
                value: { stringValue: "testing" },
              },
              {
                key: "source",
                value: { stringValue: "tempo-test-script" },
              },
            ],
          },
          scopeSpans: [
            {
              scope: {
                name: "test-tracer",
                version: "1.0.0",
              },
              spans: [
                {
                  traceId: traceId,
                  spanId: spanId,
                  name: "test-operation",
                  kind: 1, // SPAN_KIND_INTERNAL
                  startTimeUnixNano: startTimeNanos.toString(),
                  endTimeUnixNano: endTimeNanos.toString(),
                  attributes: [
                    {
                      key: "test.type",
                      value: { stringValue: "integration" },
                    },
                    {
                      key: "test.run",
                      value: { boolValue: true },
                    },
                    {
                      key: "test.timestamp",
                      value: { stringValue: new Date().toISOString() },
                    },
                  ],
                  status: {
                    code: 1, // STATUS_CODE_OK
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    if (debug) {
      console.log("Sending to Tempo OTLP HTTP URL:", tempoUrl);
      console.log("Trace ID:", traceId);
      console.log("Span ID:", spanId);
      console.log("Payload:", JSON.stringify(payload, null, 2));
    }

    const response = await axios.post(`${tempoUrl}/v1/traces`, payload, {
      headers: {
        "Content-Type": "application/json",
      },
    });

    console.log("✅ Tempo trace push successful");

    if (debug) {
      console.log(`  Status: ${response.status}`);
      console.log(`  Status Text: ${response.statusText}`);
      console.log(`  Trace ID: ${traceId}`);
      console.log(`  Span ID: ${spanId}`);
    }
  } catch (error) {
    console.error("❌ Tempo trace push failed:", error.message);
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
