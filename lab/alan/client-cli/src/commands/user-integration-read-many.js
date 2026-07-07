const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/user-integration",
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
