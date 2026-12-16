const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /health - not under /v1, no auth. Overall status plus a per-component
// check list (Postgres, OpenSearch, ...), memory and uptime.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/health" });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
