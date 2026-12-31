const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

function parseJsonFlag(name, value) {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new CliError(`--${name} must be valid JSON: ${error.message}`);
  }
}

// PATCH /v1/user-integration/:id. Unlike user-integration-create-one's
// manifest-driven interactive prompts, this is a partial update - you're
// usually only changing one field (a refreshed token, a poll interval), so
// credentials/config are taken as raw JSON blobs instead of re-walking
// every manifest field.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.id) {
    throw new CliError(
      "Usage: canknowpy user-integration-update-one --id=<id> " +
        "[--name=<name>] [--credentials=<json>] [--config=<json>] " +
        "[--poll-interval-minutes=<n>] [--sync-status=active|paused] [--url=<baseUrl>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "PATCH",
    path: `/v1/user-integration/${encodeURIComponent(args.id)}`,
    cookie,
    body: {
      name: args.name,
      credentials: parseJsonFlag("credentials", args.credentials),
      config: parseJsonFlag("config", args.config),
      pollIntervalMinutes: args.pollIntervalMinutes
        ? Number(args.pollIntervalMinutes)
        : undefined,
      syncStatus: args.syncStatus,
    },
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
