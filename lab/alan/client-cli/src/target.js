const { getSession, listUrls, normalizeUrl } = require("./session-store");
const { CliError } = require("./errors");

// Picks which remote instance a command should talk to: an explicit --url
// wins, otherwise fall back to the one saved session (ambiguous with 0 or
// 2+ saved sessions, since session.json is keyed by url).
function resolveUrl(args) {
  if (args.url) return normalizeUrl(args.url);

  const urls = listUrls();
  if (urls.length === 1) return urls[0];

  if (urls.length === 0) {
    throw new CliError(
      "No --url provided and no saved sessions found. Pass --url=<baseUrl>, " +
        "or run `canknowpy auth --url=<baseUrl> --email=<email>` first.",
    );
  }

  throw new CliError(
    `No --url provided and multiple saved sessions exist (${urls.join(", ")}). ` +
      "Pass --url=<baseUrl> to pick one.",
  );
}

function resolveTarget(args, { requireAuth = false } = {}) {
  const url = resolveUrl(args);
  const session = getSession(url);

  if (requireAuth && (!session || !session.cookie)) {
    throw new CliError(
      `No saved session for ${url}. Run: canknowpy auth --url=${url} --email=<email>`,
    );
  }

  return { url, cookie: session ? session.cookie : undefined };
}

module.exports = { resolveUrl, resolveTarget };
