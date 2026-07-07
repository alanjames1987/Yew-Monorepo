const { parseArgs } = require("../args");
const { request } = require("../http-client");
const { resolveTarget } = require("../target");
const { CliError } = require("../errors");

function splitList(value) {
  if (value === undefined) return undefined;
  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

// GET /v1/search only actually forwards q, skip, limit, createdAtFrom/To,
// and inUserIntegrationIds/ninUserIntegrationIds to the search service
// (backend/src/v1/search/search.controller.ts) - sortKey/sortValue/inIds/
// ninIds/updatedAtFrom/To are accepted by the DTO but never read past the
// controller, so they're left out here rather than implying they do
// something.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.q) {
    throw new CliError(
      "Usage: yew search --q=<query> [--limit=<n>] [--skip=<n>] " +
        "[--created-at-from=<isoDate>] [--created-at-to=<isoDate>] " +
        "[--in-user-integration-ids=<id1,id2>] [--nin-user-integration-ids=<id1,id2>] " +
        "[--url=<baseUrl>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/search",
    cookie,
    query: {
      q: args.q,
      skip: args.skip,
      limit: args.limit,
      createdAtFrom: args.createdAtFrom,
      createdAtTo: args.createdAtTo,
      inUserIntegrationIds: splitList(args.inUserIntegrationIds),
      ninUserIntegrationIds: splitList(args.ninUserIntegrationIds),
    },
  });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
