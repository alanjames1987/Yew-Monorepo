const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({ url, method: "GET", path: "/v1/user-session/me", cookie });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
