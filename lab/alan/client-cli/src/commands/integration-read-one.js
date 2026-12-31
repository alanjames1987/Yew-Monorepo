const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

async function run(argv) {
  const args = parseArgs(argv);

  if (!args.domain) {
    throw new CliError("Usage: canknowpy integration-read-one --domain=<domain> [--url=<baseUrl>]");
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: `/v1/integration/${encodeURIComponent(args.domain)}`,
    cookie,
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
