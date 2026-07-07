const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /v1/testing/session/get - dev/test scaffolding, reads back whatever
// is currently in the express-session for the request's cookie. No auth.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/v1/testing/session/get" });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
