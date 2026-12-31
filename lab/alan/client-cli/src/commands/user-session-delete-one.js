const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

// DELETE /v1/user-session/:id - revoke a specific session (e.g. one seen in
// user-session-read-many from another device), by its sessionId, not
// necessarily the one this CLI is currently using.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.id) {
    throw new CliError("Usage: canknowpy user-session-delete-one --id=<id> [--url=<baseUrl>]");
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  await request({
    url,
    method: "DELETE",
    path: `/v1/user-session/${encodeURIComponent(args.id)}`,
    cookie,
  });

  console.log(`Deleted session ${args.id}`);
}

module.exports = { run };
