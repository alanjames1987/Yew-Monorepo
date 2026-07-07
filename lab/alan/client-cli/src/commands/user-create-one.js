const { parseArgs } = require("../args");
const { promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { resolveUrl } = require("../target");
const { CliError } = require("../errors");

// POST /v1/user has no AuthorizationGuard on the backend today, so this
// command intentionally does not require or send a saved session - it just
// needs to know which remote instance to hit.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.email) {
    throw new CliError(
      "Usage: yew user-create-one --email=<email> [--url=<baseUrl>] [--name=<name>]",
    );
  }

  const url = resolveUrl(args);
  const password = await promptPassword("Password: ");

  const { data } = await request({
    url,
    method: "POST",
    path: "/v1/user",
    body: { email: args.email, password, name: args.name },
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
