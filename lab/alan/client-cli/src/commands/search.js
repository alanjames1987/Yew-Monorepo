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

// A search is two calls (Trello qpjOXRxe): POST /v1/search-query saves the
// search (q plus filters and config ids) and returns its id, then
// GET /v1/search/results runs it for one page (skip/limit). Paging the same
// search reuses the id instead of creating a new one - pass --search-query-id
// to page an existing search without creating another.
async function run(argv) {
  const args = parseArgs(argv);

  if (!args.q && !args.searchQueryId) {
    throw new CliError(
      "Usage: canknowpy search --q=<query> [--limit=<n>] [--skip=<n>] " +
        "[--created-at-from=<isoDate>] [--created-at-to=<isoDate>] " +
        "[--in-user-integration-ids=<id1,id2>] [--nin-user-integration-ids=<id1,id2>] " +
        "[--embedding-config-id=<id>] [--rerank-config-id=<id>] " +
        "[--url=<baseUrl>]\n" +
        "   or: canknowpy search --search-query-id=<id> [--limit=<n>] [--skip=<n>] [--url=<baseUrl>]",
    );
  }

  const { url, cookie } = resolveTarget(args, { requireAuth: true });

  let searchQueryId = args.searchQueryId;
  if (!searchQueryId) {
    const { data: created } = await request({
      url,
      method: "POST",
      path: "/v1/search-query",
      cookie,
      body: {
        q: args.q,
        createdAtFrom: args.createdAtFrom,
        createdAtTo: args.createdAtTo,
        inUserIntegrationIds: splitList(args.inUserIntegrationIds),
        ninUserIntegrationIds: splitList(args.ninUserIntegrationIds),
        embeddingConfigId: args.embeddingConfigId,
        rerankConfigId: args.rerankConfigId,
      },
    });
    searchQueryId = created.result.id;
  }

  const { data } = await request({
    url,
    method: "GET",
    path: "/v1/search/results",
    cookie,
    query: {
      searchQueryId,
      skip: args.skip,
      limit: args.limit,
    },
  });

  console.log(JSON.stringify(data, null, 2));
}

module.exports = { run };
