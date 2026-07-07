const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /databasecheck - not under /v1, no auth. Raw object, not wrapped in
// the usual { operation, result } envelope.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/databasecheck" });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
