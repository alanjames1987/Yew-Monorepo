const { parseArgs } = require("../args");
const { promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");
const { setSession } = require("../session-store");
const { CliError } = require("../errors");

// POST /v1/user/sign-up has no AuthorizationGuard by design: it makes an
// account plus an organization it owns. It works on first run (no accounts
// yet) and, after that, only when the server sets ALLOW_SIGNUP. Check
// user-sign-up-status-read-one if you're unsure. The backend logs the new
// account in on the same request, so the returned cookie is saved like
// `canknowpy auth` would.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.email || !args.organization) {
    throw new CliError(
      "Usage: canknowpy user-sign-up --email=<email> --organization=<name> [--name=<name>] [--url=<baseUrl>]",
    );
  }

  const url = resolveUrl(args);
  const password = await promptPassword("Password: ");

  const { data, cookie } = await request({
    url,
    method: "POST",
    path: "/v1/user/sign-up",
    body: {
      email: args.email,
      password,
      name: args.name,
      organizationName: args.organization,
    },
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
