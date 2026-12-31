const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

// PATCH /v1/user/:id only accepts `name` today; there's no way to change a
// password yet.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.id) {
    throw new CliError(
      "Usage: canknowpy user-update-one --id=<id> --name=<name> [--url=<baseUrl>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "PATCH",
    path: `/v1/user/${encodeURIComponent(args.id)}`,
    cookie,
    body: { name: args.name },
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
