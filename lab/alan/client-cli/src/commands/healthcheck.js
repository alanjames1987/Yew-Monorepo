const { parseArgs } = require("../args");
const { requestText } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /healthcheck - not under /v1, no auth. Plain-text "OK" response.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { text } = await requestText({ url, method: "GET", path: "/healthcheck" });

  console.log(text);
}

module.exports = { run };
