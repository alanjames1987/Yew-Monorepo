const { parseArgs } = require("../args");
const { promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");
const { setSession } = require("../session-store");
const { CliError } = require("../errors");

// POST /v1/user/bootstrap has no AuthorizationGuard by design - it only
// succeeds once, when no users exist yet on the target server at all
// (throws UserFirstUserAlreadyCreatedError otherwise). Check
// user-bootstrap-status-read-one first if you're unsure. The backend logs the
// new user in on the same request, so the returned cookie is saved like
// `yew auth` would.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.email) {
    throw new CliError(
      "Usage: yew user-bootstrap-create-one --email=<email> [--name=<name>] [--url=<baseUrl>]",
    );
  }

  const url = resolveUrl(args);
  const password = await promptPassword("Password: ");

  const { data, cookie } = await request({
    url,
    method: "POST",
    path: "/v1/user/bootstrap",
    body: { email: args.email, password, name: args.name },
  });

  if (cookie) {
    setSession(url, {
      cookie,
      email: args.email,
      createdAt: new Date().toISOString(),
    });
  }

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
