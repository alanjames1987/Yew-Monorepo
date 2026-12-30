const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /v1/user/sign-up-status has no AuthorizationGuard: it's meant to be
// callable before anyone is logged in. firstRun is true while no account
// exists; canSignUp says whether user-sign-up would work now.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/v1/user/sign-up-status" });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
