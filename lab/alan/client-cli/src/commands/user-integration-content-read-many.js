const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// GET /v1/user-integration-content - guarded; lists synced content the
// saved session's user can see.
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
