const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");

// GET /secretcheck - not under /v1, no auth. Returns argon2 *hashes* of a
// few configured secrets (never the secrets themselves) so you can confirm
// they're set on the target server without exposing their values. Each call
// produces a different hash (argon2 salts randomly) - this confirms
// presence/non-emptiness, not equality across calls.
async function run(argv) {
  const args = parseArgs(argv);
  const url = resolveUrl(args);

  const { data } = await request({ url, method: "GET", path: "/secretcheck" });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
