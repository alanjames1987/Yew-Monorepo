const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /v1/testing - dev/test fixture scaffolding (backend/src/v1/testing),
// no auth. Not meaningful outside of the backend's own e2e test setup.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/v1/testing" });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
