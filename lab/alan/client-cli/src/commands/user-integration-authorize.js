const { parseArgs } = require("../args");
const { requestRedirectLocation } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

// GET /v1/user-integration/oauth/:integration/authorize - the entry point
// for connecting a *new* OAuth-based integration (gmail, etc.) rather than
// user-integration-create-one, which expects hand-entered credentials and
// doesn't fit OAuth integrations. The endpoint normally 302s a browser
// straight to the provider's consent screen; this command reads that
// Location header instead of following it, since a CLI can't complete an
// OAuth consent flow on its own. Open the printed URL in a browser to finish.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.domain) {
    throw new CliError("Usage: canknowpy user-integration-authorize --domain=<domain> [--url=<baseUrl>]");
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { location } = await requestRedirectLocation({
    url,
    method: "GET",
    path: `/v1/user-integration/oauth/${encodeURIComponent(args.domain)}/authorize`,
    cookie,
  });

  console.log(location);
}

module.exports = { run };
