const { parseArgs } = require("../args");
const { promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { normalizeUrl, setSession } = require("../session-store");
const { CliError } = require("../errors");

async function run(argv) {
  const args = parseArgs(argv);

  if (!args.url || !args.email) {
    throw new CliError("Usage: canknowpy auth --url=<baseUrl> --email=<email>");
  }

  const url = normalizeUrl(args.url);
  const password = await promptPassword("Password: ");

  const { cookie } = await request({
    url,
    method: "POST",
    path: "/v1/user-session",
    body: { email: args.email, password },
  });

  if (!cookie) {
    throw new CliError("Login succeeded but no session cookie was returned.");
  }

  setSession(url, {
    cookie,
    email: args.email,
    createdAt: new Date().toISOString(),
  });

  console.log(`Authenticated as ${args.email} against ${url}`);
}

module.exports = { run };
