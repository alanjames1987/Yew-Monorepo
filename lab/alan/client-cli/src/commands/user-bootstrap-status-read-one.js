const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /v1/user/bootstrap-status has no AuthorizationGuard - it's meant to be
// callable before any user/session exists at all.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/v1/user/bootstrap-status" });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
