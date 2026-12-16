const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// GET /health/status - not under /v1, needs a logged-in session (no grant).
// Liveness/readiness plus live database checks, registered integrations and
// argon2 hashes of configured secrets (never the raw values; hashes are
// salted, so they confirm a secret is set, not that two calls match).
async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: "/health/status",
    cookie,
  });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
