const { parseArgs } = require("../args");
const { requestText } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /metrics - not under /v1, no auth. Prometheus plain-text exposition
// format, printed as-is.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { text } = await requestText({ url, method: "GET", path: "/metrics" });

  console.log(text);
}

module.exports = { run };
