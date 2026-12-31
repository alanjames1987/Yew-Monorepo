const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

// GET /v1/user-integration-content/:id - guarded, like readMany.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.id) {
    throw new CliError("Usage: canknowpy user-integration-content-read-one --id=<id> [--url=<baseUrl>]");
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: `/v1/user-integration-content/${encodeURIComponent(args.id)}`,
    cookie,
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
