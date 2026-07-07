const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// GET /v1/user-integration/debug/tasks-queued - dev-only; the backend
// returns 404 unless the *target server* is running with NODE_ENV=development,
// regardless of how this CLI is run locally. No auth required - this route
// has no AuthorizationGuard, gated by NODE_ENV alone.
async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args);

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/user-integration/debug/tasks-queued",
    cookie,
    query: {
      skip: args.skip,
      limit: args.limit,
    },
  });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
