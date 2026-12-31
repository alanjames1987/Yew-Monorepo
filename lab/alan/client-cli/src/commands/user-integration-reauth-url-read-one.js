const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

// GET /v1/user-integration/:id/reauth-url - for an *existing* user
// integration that needs re-authentication (syncStatus REAUTH_REQUIRED).
// Prints the OAuth URL for you to open in a browser; the CLI can't complete
// an OAuth consent flow itself.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.id) {
    throw new CliError("Usage: canknowpy user-integration-reauth-url-read-one --id=<id> [--url=<baseUrl>]");
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: `/v1/user-integration/${encodeURIComponent(args.id)}/reauth-url`,
    cookie,
  });

  console.log(data.url);
}

module.exports = { run };
