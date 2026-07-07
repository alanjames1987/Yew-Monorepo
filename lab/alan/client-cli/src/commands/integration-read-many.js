const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// GET /v1/integration - the catalog of integration types the server knows
// about (gmail, crawler, ftp, etc.), not a specific user's connections
// (that's user-integration-read-many).
async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/integration",
    cookie,
    query: {
      q: args.q,
      skip: args.skip,
      limit: args.limit,
      sortKey: args.sortKey,
      sortValue: args.sortValue,
    },
  });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
