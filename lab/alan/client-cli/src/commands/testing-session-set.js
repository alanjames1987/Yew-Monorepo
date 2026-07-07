const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /v1/testing/session/set - dev/test scaffolding that writes some
// fixed values into the express-session tied to whatever cookie the request
// carries (or a fresh anonymous session if none). No auth, GET despite the
// mutation - matches the actual backend route, not a CLI design choice.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/v1/testing/session/set" });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
