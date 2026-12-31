const fs = require("fs");
const path = require("path");

const { parseArgs } = require("../args");
const { requestBinary } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

async function run(argv) {
  const args = parseArgs(argv);

  if (!args.domain) {
    throw new CliError(
      "Usage: canknowpy integration-icon-read-one --domain=<domain> [--out=<path>] [--url=<baseUrl>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { buffer } = await requestBinary({
    url,
    method: "GET",
    path: `/v1/integration/${encodeURIComponent(args.domain)}/icon.png`,
    cookie,
  });

  const outPath = path.resolve(args.out || `${args.domain}-icon.png`);
  fs.writeFileSync(outPath, buffer);

  console.log(`Saved ${buffer.length} bytes to ${outPath}`);
}

module.exports = { run };
