const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

async function run(argv) {
  const args = parseArgs(argv);

  if (!args.id) {
    throw new CliError("Usage: canknowpy user-integration-delete-one --id=<id> [--url=<baseUrl>]");
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  await request({
    url,
    method: "DELETE",
    path: `/v1/user-integration/${encodeURIComponent(args.id)}`,
    cookie,
  });

  console.log(`Deleted user integration ${args.id}`);
}

module.exports = { run };
