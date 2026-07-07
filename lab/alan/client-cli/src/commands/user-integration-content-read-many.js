const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// Note: GET /v1/user-integration-content has no AuthorizationGuard on the
// backend today (unlike its readOne, and unlike /v1/user-integration) - a
// gap similar to the one flagged for POST /v1/user. This command still
// requires/sends a saved session, matching how the endpoint *should* behave.
async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/user-integration-content",
    cookie,
    query: {
      skip: args.skip,
      limit: args.limit,
      sortKey: args.sortKey,
      sortValue: args.sortValue,
    },
  });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
