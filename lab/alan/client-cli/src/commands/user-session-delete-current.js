const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");

// DELETE /v1/user-session/me destroys the session belonging to whichever
// cookie made this call - i.e. a real server-side logout. This does NOT
// touch the local session.json entry, which will keep the now-invalid
// cookie until you overwrite it with `canknowpy auth` again or remove it by hand.
async function run(argv) {
  const args = parseArgs(argv);
  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  await request({ url, method: "DELETE", path: "/v1/user-session/me", cookie });

  console.log(
    `Current session on ${url} destroyed server-side. ` +
      "session.json still has the old cookie - run `canknowpy auth` again to refresh it.",
  );
}

module.exports = { run };
