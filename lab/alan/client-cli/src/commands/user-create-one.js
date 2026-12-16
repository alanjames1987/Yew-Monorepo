const { parseArgs } = require("../args");
const { promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

// POST /v1/user is guarded: the saved session's user needs the
// user.createOne grant. The very first user on an empty server goes through
// user-bootstrap-create-one instead.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.email) {
    throw new CliError(
      "Usage: yew user-create-one --email=<email> [--url=<baseUrl>] [--name=<name>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });
  const password = await promptPassword("Password: ");

  const { data } = await request({
    url,
    method: "POST",
    path: "/v1/user",
    cookie,
    body: { email: args.email, password, name: args.name },
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
