const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// GET /v1/user-session - lists the logged-in user's own sessions (server
// scopes by req.session.userId), useful for seeing/auditing active logins
// across devices before revoking one with user-session-delete-one.
async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/user-session",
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
