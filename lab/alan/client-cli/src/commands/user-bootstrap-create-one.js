const { parseArgs } = require("../args");
const { promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");
const { CliError } = require("../errors");

// POST /v1/user/bootstrap has no AuthorizationGuard by design - it only
// succeeds once, when no users exist yet on the target server at all
// (throws UserFirstUserAlreadyCreatedError otherwise). Check
// user-bootstrap-status-read-one first if you're unsure.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.email) {
    throw new CliError(
      "Usage: yew user-bootstrap-create-one --email=<email> [--name=<name>] [--url=<baseUrl>]",
    );
  }

  const url = resolveUrl(args);
  const password = await promptPassword("Password: ");

  const { data } = await request({
    url,
    method: "POST",
    path: "/v1/user/bootstrap",
    body: { email: args.email, password, name: args.name },
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
