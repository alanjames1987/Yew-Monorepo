const { parseArgs } = require("../args");
const { promptText, promptPassword } = require("../prompt");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { loadManifest } = require("../manifest");
const { CliError } = require("../errors");

const SENSITIVE_FIELD_PATTERN = /password|secret|token/i;

function coerceValue(value, type) {
  if (type === "number") return Number(value);
  if (type === "boolean") return value === "true" || value === "1";
  return value;
}

async function promptCredentials(domain, manifest) {
  const credentials = {};

  if (!manifest || !manifest.credentials) {
    console.log(
      `No local manifest found for "${domain}" - creating the integration with empty credentials.`,
    );
    return credentials;
  }

  console.log(
    `Found manifest for "${domain}" (${manifest.name}). Enter credential values (blank to skip optional fields):`,
  );

  for (const [field, spec] of Object.entries(manifest.credentials)) {
    const description = spec.description ? ` - ${spec.description}` : "";
    const optionalTag = spec.required ? "" : " [optional]";
    const label = `  ${field}${optionalTag}${description}: `;

    const value = SENSITIVE_FIELD_PATTERN.test(field)
      ? await promptPassword(label)
      : await promptText(label);

    if (value === "") {
      if (spec.required) {
        throw new CliError(
          `"${field}" is required for the "${domain}" integration.`,
        );
      }
      continue;
    }

    credentials[field] = coerceValue(value, spec.type);
  }

  return credentials;
}

function parseJsonFlag(name, value) {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new CliError(`--${name} must be valid JSON: ${error.message}`);
  }
}

async function run(argv) {
  const args = parseArgs(argv);

  if (!args.domain) {
    throw new CliError(
      "Usage: canknowpy user-integration-create-one --domain=<domain> " +
        "[--name=<name>] [--config=<json>] " +
        "[--poll-interval-minutes=<n>] [--url=<baseUrl>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });
  const manifest = loadManifest(args.domain);
  const credentials = await promptCredentials(args.domain, manifest);

  const { data } = await request({
    url,
    method: "POST",
    path: "/v1/user-integration",
    cookie,
    body: {
      integrationDomain: args.domain,
      name: args.name,
      credentials,
      config: parseJsonFlag("config", args.config),
      pollIntervalMinutes: args.pollIntervalMinutes
        ? Number(args.pollIntervalMinutes)
        : undefined,
    },
  });

  console.log(JSON.stringify(data.result, null, 2));
}

module.exports = { run };
